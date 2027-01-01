import SwiftUI
import WatchKit

@main
struct OpenAthleteWatchApp: App {
  @WKApplicationDelegateAdaptor private var delegate: AppDelegate

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(WorkoutManager.shared)
        .environment(SettingsStore.shared)
        .environment(Account.shared)
    }
  }
}

final class AppDelegate: NSObject, WKApplicationDelegate {
  /// The system does not reliably announce a workout to recover: what the last
  /// recording left behind is reason enough to look
  func applicationDidFinishLaunching() {
    if !RecordingStore.shared.isEmpty { recover() }
  }

  /// watchOS relaunches the app during a workout after a crash or update
  func handleActiveWorkoutRecovery() { recover() }

  /// The system wakes the app for map files that came meanwhile
  func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
    for task in backgroundTasks {
      switch task {
      case let task as WKURLSessionRefreshBackgroundTask
      where task.sessionIdentifier == MapDownloads.sessionId:
        takeMaps(of: task)
      case let task as WKURLSessionRefreshBackgroundTask
      where task.sessionIdentifier == Outbox.sessionId:
        takeAnswers(of: task)
      case let task as WKSnapshotRefreshBackgroundTask:
        task.setTaskCompleted(
          restoredDefaultState: true, estimatedSnapshotExpiration: .distantFuture, userInfo: nil)
      default:
        task.setTaskCompletedWithSnapshot(false)
      }
    }
  }

  private func takeMaps(of task: WKURLSessionRefreshBackgroundTask) {
    var isDone = false
    let finish = {
      guard !isDone else { return }
      isDone = true
      task.setTaskCompletedWithSnapshot(false)
    }
    task.expirationHandler = { DispatchQueue.main.async(execute: finish) }
    guard let downloads = VectorMapStore.shared.downloads as? MapDownloads else { return finish() }
    downloads.afterEvents {
      Task { @MainActor in
        // Tells the app, and goes on with what was refused
        await VectorMapStore.shared.refresh()
        finish()
      }
    }
  }

  /// The server answered to a recording while the app was closed
  private func takeAnswers(of task: WKURLSessionRefreshBackgroundTask) {
    var isDone = false
    let finish = {
      guard !isDone else { return }
      isDone = true
      task.setTaskCompletedWithSnapshot(false)
    }
    task.expirationHandler = { DispatchQueue.main.async(execute: finish) }
    Outbox.shared.whenTold(finish)
  }

  private func recover() {
    #if DEBUG
      if WorkoutManager.isDemo { return }
    #endif
    Task { @MainActor in await WorkoutManager.shared.recover() }
  }
}
