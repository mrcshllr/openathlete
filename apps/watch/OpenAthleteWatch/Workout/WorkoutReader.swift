import CoreLocation
import HealthKit

/// Reads a workout this app saved back from Apple Health, which alone has
/// all of it: also after a crash, and what the sensors measured
struct WorkoutReader {
  private let store = HKHealthStore()

  /// Nil while Apple Health does not have it or the watch is locked
  func file(of workoutId: UUID) async -> WorkoutFile? {
    guard let workout = await samples(
      of: HKObjectType.workoutType(), HKQuery.predicateForObject(with: workoutId)
    ).first as? HKWorkout
    else { return nil }

    let perMinute = HKUnit.count().unitDivided(by: .minute())
    let isBike = workout.workoutActivityType == .cycling
    let isRun = workout.workoutActivityType == .running
    var file = WorkoutFile(
      start: workout.startDate, end: workout.endDate,
      tcxSport: isBike ? "Biking" : isRun ? "Running" : "Other")
    let events = workout.workoutEvents ?? []
    file.lapStarts = events.filter { $0.type == .lap }.map(\.dateInterval.start)
    file.pauses = Self.pauses(events, until: workout.endDate)
    file.calories = workout.statistics(for: HKQuantityType(.activeEnergyBurned))?
      .sumQuantity()?.doubleValue(for: .kilocalorie())
    file.route = await fixes(of: workout)
    file.heartRate = await series(.heartRate, perMinute, workout)
    switch workout.workoutActivityType {
    case .cycling:
      file.distance = await series(.distanceCycling, .meter(), workout)
      file.power = await series(.cyclingPower, .watt(), workout)
      file.cadence = await series(.cyclingCadence, perMinute, workout)
    case .running:
      file.distance = await series(.distanceWalkingRunning, .meter(), workout)
      file.power = await series(.runningPower, .watt(), workout)
    case .hiking:
      file.distance = await series(.distanceWalkingRunning, .meter(), workout)
    default:
      // On skis the server measures the track, as for the iPhone's import
      break
    }
    return file.hasPoints ? file : nil
  }

  static func pauses(_ events: [HKWorkoutEvent], until end: Date) -> [DateInterval] {
    var pauses: [DateInterval] = []
    var since: Date?
    for event in events.sorted(by: { $0.dateInterval.start < $1.dateInterval.start }) {
      if event.type == .pause, since == nil { since = event.dateInterval.start }
      if event.type == .resume, let start = since {
        pauses.append(DateInterval(start: start, end: event.dateInterval.start))
        since = nil
      }
    }
    if let since, since < end { pauses.append(DateInterval(start: since, end: end)) }
    return pauses
  }

  private func samples(of type: HKSampleType, _ predicate: NSPredicate) async -> [HKSample] {
    await withCheckedContinuation { done in
      store.execute(
        HKSampleQuery(
          sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit,
          sortDescriptors: [
            NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
          ]
        ) { _, samples, _ in done.resume(returning: samples ?? []) })
    }
  }

  private func series(
    _ id: HKQuantityTypeIdentifier, _ unit: HKUnit, _ workout: HKWorkout
  ) async -> [WorkoutFile.Sample] {
    let type = HKQuantityType(id)
    var all: [WorkoutFile.Sample] = []
    for case let sample as HKQuantitySample in await samples(
      of: type, HKQuery.predicateForObjects(from: workout))
    {
      let whole = WorkoutFile.Sample(
        start: sample.startDate, end: sample.endDate,
        value: sample.quantity.doubleValue(for: unit),
        isSensor: sample.metadata?[SensorRecorder.metadataKey] != nil)
      // One sample can hold the values of many minutes
      let parts = sample.count > 1 ? await values(in: sample, type, unit, whole.isSensor) : []
      all += parts.isEmpty ? [whole] : parts
    }
    return WorkoutFile.preferringSensors(all.sorted { $0.start < $1.start })
  }

  private func values(
    in sample: HKQuantitySample, _ type: HKQuantityType, _ unit: HKUnit, _ isSensor: Bool
  ) async -> [WorkoutFile.Sample] {
    await withCheckedContinuation { finish in
      var parts: [WorkoutFile.Sample] = []
      var isFinished = false
      store.execute(
        HKQuantitySeriesSampleQuery(
          quantityType: type, predicate: HKQuery.predicateForObject(with: sample.uuid)
        ) { _, quantity, interval, _, done, error in
          guard !isFinished else { return }
          if let quantity, let interval {
            parts.append(
              WorkoutFile.Sample(
                start: interval.start, end: interval.end,
                value: quantity.doubleValue(for: unit), isSensor: isSensor))
          }
          if done || error != nil {
            isFinished = true
            finish.resume(returning: parts)
          }
        })
    }
  }

  private func fixes(of workout: HKWorkout) async -> [WorkoutFile.Fix] {
    var all: [CLLocation] = []
    for case let route as HKWorkoutRoute in await samples(
      of: HKSeriesType.workoutRoute(), HKQuery.predicateForObjects(from: workout))
    {
      all += await withCheckedContinuation { (finish: CheckedContinuation<[CLLocation], Never>) in
        var points: [CLLocation] = []
        var isFinished = false
        store.execute(
          HKWorkoutRouteQuery(route: route) { _, batch, done, error in
            guard !isFinished else { return }
            points += batch ?? []
            if done || error != nil {
              isFinished = true
              finish.resume(returning: points)
            }
          })
      }
    }
    return all.filter { $0.horizontalAccuracy >= 0 }.map {
      WorkoutFile.Fix(
        time: $0.timestamp, latitude: $0.coordinate.latitude, longitude: $0.coordinate.longitude,
        altitude: $0.verticalAccuracy >= 0 ? $0.altitude : nil)
    }
  }
}
