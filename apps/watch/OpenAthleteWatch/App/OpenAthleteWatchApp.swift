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
  /// watchOS relaunches the app during a workout after a crash or update
  func handleActiveWorkoutRecovery() {
    WorkoutManager.shared.recover()
  }
}
