import UIKit
import WebKit
import HealthKit
import Capacitor

// Samples stay native. Only one user-selected summary can leave the sheet.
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
            let list = WorkoutList(style: .insetGrouped)
            list.allowSelection = call.getBool("allowSelection") == true
            list.finishSelection = { [weak self] summary in
                guard let url = self?.bridge?.webView?.url, url.scheme == "capacitor", url.host == "localhost",
                      url.port == nil, UIApplication.shared.applicationState == .active,
                      let summary = summary else { call.resolve(); return }
                call.resolve(summary)
            }
            let screen = UINavigationController(rootViewController: list)
            screen.isModalInPresentation = true
            parent.present(screen, animated: true)
        }
    }
}

private final class WorkoutList: UITableViewController {
    private let store = HKHealthStore()
    private var active: HKQuery?
    private var request = UUID()
    private var rows: [HKWorkout] = []
    var allowSelection = false
    var finishSelection: ((JSObject?) -> Void)?
    private var message = "최근 30일 달리기를 불러오면 이 화면에 돌아올 때 새로고침합니다. 조회만 하면 서버에 보내지 않습니다."
    private var refreshOnReturn = false
    private var busy = false
    private var didRead = false

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Apple 건강"
        navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(close))
        tableView.rowHeight = UITableView.automaticDimension
        tableView.estimatedRowHeight = 72
        NotificationCenter.default.addObserver(self, selector: #selector(background),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(resume),
            name: UIApplication.didBecomeActiveNotification, object: nil)
    }
    @objc private func background() {
        refreshOnReturn = didRead && viewIfLoaded?.window != nil && !isBeingDismissed
        clearResults()
    }
    @objc private func resume() {
        guard refreshOnReturn, !busy, viewIfLoaded?.window != nil,
              navigationController?.topViewController === self,
              navigationController?.isBeingDismissed == false else { return }
        refreshOnReturn = false
        guard HKHealthStore.isHealthDataAvailable() else { return }
        busy = true
        request = UUID()
        message = "최근 달리기를 확인하고 있어요."
        tableView.reloadData()
        read(request)
    }
    @objc private func close() { complete(nil) }
    private func complete(_ summary: JSObject?) {
        guard let done = finishSelection else { return }
        finishSelection = nil
        refreshOnReturn = false
        clearResults()
        dismiss(animated: true) { done(summary) }
    }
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
        refreshOnReturn = false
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
            if allowSelection {
                cell.accessoryType = .disclosureIndicator
                cell.accessibilityTraits = .button
                cell.accessibilityHint = "계정 일지에 저장할 요약 확인"
            } else { cell.selectionStyle = .none }
        }
        cell.contentConfiguration = config
        return cell
    }
    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        if indexPath.section == 1 {
            guard allowSelection, !busy, rows.indices.contains(indexPath.row),
                  UIApplication.shared.applicationState == .active else { return }
            let workout = rows[indexPath.row]
            var summary: JSObject = ["id": workout.uuid.uuidString, "sport": "달리기",
                "startedAt": ISO8601DateFormatter().string(from: workout.startDate),
                "durationS": Int(workout.duration.rounded())]
            if let distance = workout.totalDistance?.doubleValue(for: .meter()), distance.isFinite, distance > 0 {
                summary["distanceM"] = distance
            }
            complete(summary)
            return
        }
        guard indexPath.section == 0, !busy else { return }
        refreshOnReturn = false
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
                let time = DateFormatter.localizedString(from: Date(), dateStyle: .none, timeStyle: .short)
                let detail = list.isEmpty ? "최근 30일 달리기가 보이지 않아요. 건강 앱에서 운동 읽기 권한을 확인해 주세요." :
                    (self.allowSelection ? "달리기를 선택하면 계정 일지에 저장할 요약을 확인할 수 있어요." : "조회 전용입니다. 저장하려면 계정과 기록 보관 설정을 확인해 주세요.")
                self.finish(list, "\(time) 확인\n\(detail)")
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
