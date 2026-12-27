import AppIntents

/// The sports to choose from in the watch's settings (Action Button >
/// Workout). The names are written out here because the system reads them
/// from the built app; a test compares them with `Sport.title`.
extension Sport: AppEnum {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Sportart"

  static var caseDisplayRepresentations: [Sport: DisplayRepresentation] = [
    .running: "Laufen",
    .trailRunning: "Trailrunning",
    .skiTouring: "Skitour",
    .nordicClassic: "Langlauf klassisch",
    .nordicSkating: "Langlauf Skating",
    .roadBike: "Rennrad",
    .gravelBike: "Gravel",
    .mountainBike: "Mountainbike",
    .hiking: "Wandern",
    .mountaineering: "Bergsteigen",
  ]
}

/// The first press of the Action button on an Apple Watch Ultra
struct StartRecordingIntent: StartWorkoutIntent {
  static var title: LocalizedStringResource = "Training starten"

  static var suggestedWorkouts: [StartRecordingIntent] {
    Sport.allCases.map { StartRecordingIntent($0) }
  }

  @Parameter(title: "Sportart")
  var workoutStyle: Sport

  init() { workoutStyle = .running }
  init(_ sport: Sport) { workoutStyle = sport }

  var displayRepresentation: DisplayRepresentation {
    Sport.caseDisplayRepresentations[workoutStyle] ?? "Training"
  }

  static var openAppWhenRun: Bool { true }

  @MainActor
  func perform() async throws -> some IntentResult {
    await WorkoutManager.shared.pressActionButton(sport: workoutStyle)
    return .result()
  }
}

/// Every further press
struct LapIntent: AppIntent {
  static var title: LocalizedStringResource = "Neue Runde"

  @MainActor
  func perform() async throws -> some IntentResult {
    await WorkoutManager.shared.pressActionButton(sport: nil)
    return .result()
  }
}

enum ActionButton {
  /// Tells the system what the button does while a recording runs, however it
  /// was started
  static func offerLap() {
    Task {
      _ = try? await StartRecordingIntent().donate(
        result: .result(actionButtonIntent: LapIntent()))
    }
  }
}
