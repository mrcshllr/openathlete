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

  private func recover() {
    #if DEBUG
      if WorkoutManager.isDemo { return }
    #endif
    Task { @MainActor in await WorkoutManager.shared.recover() }
  }
}
