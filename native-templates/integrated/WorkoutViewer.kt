package io.trainoracle.app

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.text.format.DateFormat
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.lifecycle.Lifecycle
import com.getcapacitor.Plugin
import com.getcapacitor.JSObject
import com.getcapacitor.annotation.ActivityCallback
import androidx.activity.result.ActivityResult
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Duration
import java.time.Instant
import java.util.Date
import kotlinx.coroutines.*

@CapacitorPlugin(name = "WorkoutViewer")
class WorkoutViewerPlugin : Plugin() {
    @PluginMethod fun present(call: PluginCall) {
        activity.runOnUiThread {
            val url = android.net.Uri.parse(bridge.webView.url ?: "")
            if (url.scheme != "https" || url.host != "localhost" || url.port != -1 ||
                !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                call.reject("UNAVAILABLE")
                return@runOnUiThread
            }
            try {
                val intent = Intent(activity, WorkoutListActivity::class.java)
                    .putExtra("allowSelection", call.getBoolean("allowSelection", false) == true)
                startActivityForResult(call, intent, "workoutSelected")
            } catch (_: Exception) { call.reject("UNAVAILABLE") }
        }
    }
    @ActivityCallback
    private fun workoutSelected(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val data = result.data
        val url = android.net.Uri.parse(bridge.webView.url ?: "")
        if (url.scheme != "https" || url.host != "localhost" || url.port != -1 ||
            result.resultCode != Activity.RESULT_OK || data == null || call.getBoolean("allowSelection", false) != true) {
            call.resolve()
            return
        }
        val summary = JSObject()
        summary.put("id", data.getStringExtra("id"))
        summary.put("sport", data.getStringExtra("sport"))
        summary.put("startedAt", data.getStringExtra("startedAt"))
        summary.put("durationS", data.getLongExtra("durationS", 0L))
        call.resolve(summary)
    }
}

private const val DISCLOSURE = "최근 30일 운동을 기기에서 읽습니다. 직접 선택하고 저장에 동의한 운동의 날짜, 종류와 소요 시간만 계정 일지에 보냅니다."
private fun Activity.dp(n: Int) = (n * resources.displayMetrics.density).toInt()
private fun Activity.label(value: String, size: Float = 16f, bold: Boolean = false) = TextView(this).apply {
    text = value
    textSize = size
    setTextColor(Color.rgb(23, 34, 30))
    if (bold) setTypeface(typeface, Typeface.BOLD)
    setPadding(0, dp(9), 0, dp(9))
    isSaveEnabled = false
}

private fun Activity.page() = LinearLayout(this).apply content@{
    orientation = LinearLayout.VERTICAL
    val scroll = ScrollView(context).apply {
        setBackgroundColor(Color.WHITE)
        addView(this@content)
    }
    setContentView(scroll)
    ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
        val margin = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        v.setPadding(margin.left+dp(20), margin.top+dp(12), margin.right+dp(20), margin.bottom+dp(20))
        insets
    }
    ViewCompat.requestApplyInsets(scroll)
}

class HealthPermissionsRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        page().apply {
            addView(label("운동 기록 읽기", 24f, true))
            addView(label(DISCLOSURE))
            addView(label("보려는 운동만 직접 확인할 수 있습니다. Health Connect의 앱 권한에서 언제든지 읽기 권한을 끌 수 있습니다."))
            addView(Button(context).apply {
                text = "개인정보처리방침"
                setOnClickListener {
                    val link = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://trainoracle.io/legal/privacy.html"))
                    if (link.resolveActivity(packageManager) != null) startActivity(link)
                }
            })
            addView(Button(context).apply { text = "닫기"; setOnClickListener { finish() } })
        }
    }
}

class WorkoutListActivity : ComponentActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val permissions = setOf(HealthPermission.getReadPermission(ExerciseSessionRecord::class))
    private lateinit var status: TextView
    private lateinit var load: Button
    private lateinit var rows: LinearLayout
    private var job: Job? = null
    private var awaitingGrant = false
    private var didRead = false
    private var refreshOnReturn = false
    private val permission = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
        awaitingGrant = false
        if (granted.containsAll(permissions)) refresh(false)
        else hint("Health Connect의 앱 권한에서 운동 읽기를 허용해 주세요.")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val content = page()
        content.addView(Button(this).apply { text = "돌아가기"; setOnClickListener { finish() } })
        content.addView(label("Health Connect", 25f, true))
        content.addView(label(DISCLOSURE))
        load = Button(this).apply { text = "운동 기록 불러오기"; setOnClickListener { refresh(true) } }
        status = label("운동을 불러오면 이 화면에 돌아올 때 새로고침합니다. 삼성 헬스에서는 Health Connect에 운동을 공유해 주세요.")
        status.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        rows = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; isSaveEnabled = false }
        content.addView(load)
        content.addView(status)
        content.addView(rows)
    }
    private fun hint(value: String) {
        status.text = value
        load.isEnabled = true
    }
    private fun refresh(canRequest: Boolean) {
        if (isFinishing || isDestroyed || awaitingGrant) return
        job?.cancel()
        load.isEnabled = false
        status.text = "확인 중…"
        rows.removeAllViews()
        job = scope.launch {
            try {
                when (HealthConnectClient.getSdkStatus(this@WorkoutListActivity)) {
                    HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> {
                        hint("Health Connect를 설치하거나 업데이트한 다음 다시 시도해 주세요.")
                        return@launch
                    }
                    HealthConnectClient.SDK_AVAILABLE -> Unit
                    else -> { hint("이 기기에서는 Health Connect를 사용할 수 없습니다."); return@launch }
                }
                val client = HealthConnectClient.getOrCreate(this@WorkoutListActivity)
                if (!client.permissionController.getGrantedPermissions().containsAll(permissions)) {
                    didRead = false
                    if (canRequest) {
                        awaitingGrant = true
                        permission.launch(permissions)
                    } else hint("운동 읽기 권한을 확인해 주세요.")
                    return@launch
                }
                val end = Instant.now()
                val start = end.minus(Duration.ofDays(30))
                val result = client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start,end), ascendingOrder = false, pageSize = 100))
                if (!client.permissionController.getGrantedPermissions().containsAll(permissions)) throw SecurityException()
                ensureActive()
                if (isFinishing || isDestroyed) return@launch
                val items = result.records.filter { it.startTime >= start && it.endTime <= end && it.endTime > it.startTime }
                    .distinctBy { it.metadata.id }
                didRead = true
                val checked = DateFormat.getTimeFormat(this@WorkoutListActivity).format(Date()) + " 확인\n"
                load.text = "새로고침"
                hint(checked + if (items.isEmpty()) "최근 30일에 표시할 운동이 없습니다. 삼성 헬스의 운동 공유 설정을 확인해 주세요."
                     else "최근 운동 " + items.size + "건" + if (result.pageToken != null) " (최대 100건)" else "")
                for (item in items) {
                    val name = when (item.exerciseType) {
                        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "달리기"
                        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "트레드밀"
                        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "걷기"
                        ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "자전거"
                        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "근력 운동"
                        else -> "운동"
                    }
                    val seconds = Duration.between(item.startTime, item.endTime).seconds
                    val date = Date.from(item.startTime)
                    val whenText = DateFormat.getMediumDateFormat(this@WorkoutListActivity).format(date) +
                        "   " + DateFormat.getTimeFormat(this@WorkoutListActivity).format(date)
                    rows.addView(label(name + "    " + seconds/60 + "분 " + seconds%60 + "초",19f,true))
                    rows.addView(label(whenText,15f))
                    if (intent.getBooleanExtra("allowSelection", false)) {
                        rows.addView(Button(this@WorkoutListActivity).apply {
                            text = "일지에 저장할 요약 확인"
                            setOnClickListener {
                                if (!lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) || isFinishing) return@setOnClickListener
                                setResult(Activity.RESULT_OK, Intent().putExtra("id", item.metadata.id)
                                    .putExtra("sport", name).putExtra("startedAt", item.startTime.toString())
                                    .putExtra("durationS", seconds))
                                finish()
                            }
                        })
                    }
                    rows.addView(View(this@WorkoutListActivity).apply { setBackgroundColor(Color.LTGRAY) }, -1, 1)
                }
            } catch (e: CancellationException) { throw e }
              catch (_: Exception) { awaitingGrant = false; hint("운동을 읽지 못했습니다. 앱 권한을 확인하고 다시 시도해 주세요.") }
        }
    }
    override fun onResume() {
        super.onResume()
        if (refreshOnReturn && !awaitingGrant) {
            refreshOnReturn = false
            refresh(false)
        }
    }
    override fun onStop() {
        refreshOnReturn = didRead && !awaitingGrant && !isFinishing
        job?.cancel()
        rows.removeAllViews()
        if (!awaitingGrant) hint("운동을 다시 불러오세요.")
        super.onStop()
    }
    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}
