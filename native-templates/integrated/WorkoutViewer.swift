import UIKit
import WebKit
import HealthKit
import Capacitor

// The WebView may open a screen. It cannot request permission or obtain samples.
@objc(WorkoutViewerPlugin)
public final class WorkoutViewerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WorkoutViewerPlugin"
    public let jsName = "WorkoutViewer"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "present", returnType: CAPPluginReturnPromise)]

    @objc func present(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let parent = self?.bridge?.viewController, parent.view.window != nil,
                  let url = self?.bridge?.webView?.url, url.scheme == "capacitor", url.host == "localhost", url.port == nil,
                  UIApplication.shared.applicationState == .active, parent.presentedViewController == nil else {
                call.reject("UNAVAILABLE")
                return
            }
            let screen = UINavigationController(rootViewController: WorkoutList(style: .insetGrouped))
            parent.present(screen, animated: true) { call.resolve() }
        }
    }
}

private final class WorkoutList: UITableViewController {
    private let store = HKHealthStore()
    private var active: HKQuery?
    private var request = UUID()
    private var rows: [HKWorkout] = []
    private var message = "최근 30일간의 달리기를 이 기기에서만 확인합니다. 운동을 서버로 보내거나 일지에 저장하지 않습니다."
    private var busy = false
    private var didRead = false

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Apple 건강"
        navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(close))
        tableView.rowHeight = UITableView.automaticDimension
        tableView.estimatedRowHeight = 72
        NotificationCenter.default.addObserver(self, selector: #selector(clearResults),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
    }
    @objc private func close() { clearResults(); dismiss(animated: true) }
    @objc private func clearResults() {
        request = UUID()
        if let q = active { store.stop(q) }
        active = nil
        busy = false
        rows.removeAll()
        message = "달리기를 다시 불러오세요. 이 화면을 닫으면 불러온 기록은 지워집니다."
        tableView.reloadData()
    }
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        clearResults()
    }
    override func numberOfSections(in tableView: UITableView) -> Int { 2 }
    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        section == 0 ? 1 : rows.count
    }
    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        section == 0 ? nil : (rows.isEmpty ? nil : "최근 달리기 \(rows.count)건")
    }
    override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
        section == 0 ? message : nil
    }
    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        var config = cell.defaultContentConfiguration()
        if indexPath.section == 0 {
            config.text = busy ? "확인 중…" : (didRead ? "새로고침" : "달리기 기록 불러오기")
            config.textProperties.color = .systemBlue
            cell.accessibilityTraits = .button
        } else {
            let workout = rows[indexPath.row]
            let seconds = Int(workout.duration.rounded())
            let time = String(format: "%d분 %02d초", seconds / 60, seconds % 60)
            let date = DateFormatter.localizedString(from: workout.startDate, dateStyle: .medium, timeStyle: .short)
            if let metres = workout.totalDistance?.doubleValue(for: .meter()), metres > 0 {
                let pace = Int((workout.duration * 1000 / metres).rounded())
                config.text = String(format: "%.2f km   %@", metres / 1000, time)
                config.secondaryText = date + String(format: "\n평균 페이스 %d:%02d/km", pace / 60, pace % 60)
            } else {
                config.text = "달리기   " + time
                config.secondaryText = date
            }
            config.secondaryTextProperties.numberOfLines = 0
            cell.selectionStyle = .none
        }
        cell.contentConfiguration = config
        return cell
    }
    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard indexPath.section == 0, !busy else { return }
        guard HKHealthStore.isHealthDataAvailable() else { finish([], "이 기기에서는 Apple 건강을 사용할 수 없습니다."); return }
        let ticket = UUID()
        request = ticket
        busy = true
        rows.removeAll()
        tableView.reloadData()
        store.requestAuthorization(toShare: [], read: [HKObjectType.workoutType()]) { [weak self] ok, error in
            DispatchQueue.main.async {
                guard let self = self, self.request == ticket, self.view.window != nil else { return }
                guard ok && error == nil else {
                    self.finish([], "건강 앱에서 트레인오라클의 운동 읽기 권한을 확인해 주세요.")
                    return
                }
                self.read(ticket)
            }
        }
    }
    private func read(_ ticket: UUID) {
        let end = Date()
        let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForWorkouts(with: .running),
            HKQuery.predicateForSamples(withStart: end.addingTimeInterval(-30 * 86400), end: end, options: [.strictStartDate, .strictEndDate])
        ])
        let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: predicate, limit: 100,
            sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]) { [weak self] _, samples, error in
            DispatchQueue.main.async {
                guard let self = self, self.request == ticket, self.view.window != nil else { return }
                self.active = nil
                let list = (samples as? [HKWorkout]) ?? []
                if error != nil { self.finish([], "운동을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요."); return }
                self.didRead = true
                self.finish(list, list.isEmpty ? "표시할 달리기가 없습니다. 최근 30일의 기록과 건강 앱의 읽기 권한을 확인해 주세요." :
                    "최근 30일 중 최대 100건을 표시합니다. 이 기기에서만 볼 수 있습니다.")
            }
        }
        active = query
        store.execute(query)
    }
    private func finish(_ list: [HKWorkout], _ text: String) {
        rows = list
        message = text
        busy = false
        tableView.reloadData()
    }
}
