import Foundation

/// A planned session as bars: as wide as each step is long, as high as it is
/// hard
enum SessionProfile {
  struct Bar: Equatable {
    var seconds: Double
    /// 0 to 1
    var height: Double
  }

  static func bars(_ steps: [RunStep], sport: Sport) -> [Bar] {
    // Each measure against its hardest step: watts and pulse do not compare
    var hardest: [StepTarget.Kind: Double] = [:]
    for target in steps.compactMap(\.target) {
      hardest[target.kind] = max(hardest[target.kind] ?? 0, target.high)
    }
    return steps.map { step in
      Bar(seconds: seconds(step, sport: sport), height: height(step, hardest: hardest))
    }
  }

  private static func height(_ step: RunStep, hardest: [StepTarget.Kind: Double]) -> Double {
    if let target = step.target, target.kind != .cadence, let top = hardest[target.kind], top > 0 {
      // Even an easy step is over half of the hardest: cut off below, the
      // height shows the difference
      let share = max(0, ((target.low + target.high) / 2 / top - 0.4) / 0.6)
      return max(0.2, share) * (hasWork(step) ? 1 : 0.8)
    }
    switch step.intensity {
    case "WARMUP", "COOLDOWN": return 0.45
    case "REST", "RECOVERY": return 0.3
    default: return 0.85
    }
  }

  private static func hasWork(_ step: RunStep) -> Bool {
    !step.isRecovery && step.intensity != "WARMUP" && step.intensity != "COOLDOWN"
  }

  /// An estimate where the step does not end by time
  private static func seconds(_ step: RunStep, sport: Sport) -> Double {
    switch step.duration {
    case .time(let seconds): return seconds
    case .distance(let meters):
      if let target = step.target, target.kind == .pace || target.kind == .speed, target.low > 0 {
        return meters / ((target.low + target.high) / 2)
      }
      switch sport.kind {
      case .run: return meters / 3
      case .bike: return meters / 8
      case .ski: return meters / 2.5
      case .walk: return meters / 1.3
      }
    default: return 120
    }
  }
}

/// The day of a planned session, as the start list names it
enum PlannedDay {
  /// "Morgen", "Mi. 30.12."; nil for today
  static func title(_ date: String?, now: Date = Date()) -> String? {
    guard let date, date != Account.day(now) else { return nil }
    let calendar = Calendar.current
    if let tomorrow = calendar.date(byAdding: .day, value: 1, to: now),
      date == Account.day(tomorrow)
    {
      return "Morgen"
    }
    let parts = date.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3,
      let day = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    else { return date }
    let format = DateFormatter()
    format.locale = Locale(identifier: "de_DE")
    format.dateFormat = "EE d.M."
    return format.string(from: day)
  }
}

/// Samples for the settings' preview and the UI tests
extension PlannedSession {
  static let preview: PlannedSession = {
    func step(_ intensity: String, _ seconds: Double, _ low: Double, _ high: Double) -> PlannedStep {
      .step(
        PlannedStep.Step(
          stepOrder: 0, intensity: intensity, description: "", durationType: "TIME",
          durationValue: seconds, targetType: "POWER", targetValueLow: low, targetValueHigh: high))
    }
    return PlannedSession(
      eventId: 0, name: "3min Pendelintervalle", sport: "RUNNING", description: "",
      goalDuration: 4500,
      steps: [
        step("WARMUP", 900, 210, 255),
        .repeatBlock(
          count: 6,
          steps: [
            step("INTERVAL", 180, 309, 315), step("RECOVERY", 90, 225, 255),
            step("INTERVAL", 90, 318, 327), step("RECOVERY", 90, 225, 255),
          ]),
        step("COOLDOWN", 900, 210, 255),
      ])
  }()
}

extension IntervalStatus {
  static let preview = sample(index: 5, remaining: "1:24", progress: 0.53, value: 312)
  static let previewRest = sample(index: 6, remaining: "0:38", progress: 0.58, value: 236)

  private static func sample(
    index: Int, remaining: String, progress: Double, value: Double
  ) -> IntervalStatus {
    let steps = RunStep.flatten(PlannedSession.preview.steps, profile: nil)
    let step = steps[index]
    return IntervalStatus(
      step: step, index: index + 1, count: steps.count, remainingText: remaining,
      remainingUnit: "", progress: progress, target: step.target,
      status: step.target?.status(value), value: value, currentText: step.target?.format(value),
      next: steps[index + 1], finished: false)
  }
}
