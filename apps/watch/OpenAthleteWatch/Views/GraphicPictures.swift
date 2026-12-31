import SwiftUI

/// The pictures added with the rows of a page: against a target, a lap, the
/// route or the day's goals. As the others, each takes the room it is given.
struct GraphicPainter {
  let snapshot: MetricsSnapshot
  let interval: IntervalStatus?
  let compact: Bool

  static let heartRate = Color(red: 1.00, green: 0.42, blue: 0.40)
  static let pace = Color(red: 0.31, green: 0.76, blue: 0.94)
  static let climb = Color(red: 0.37, green: 0.83, blue: 0.54)
  static let power = Color(red: 0.78, green: 0.61, blue: 1.00)
  static let time = Color(red: 1.00, green: 0.82, blue: 0.25)
  static let target = Color(red: 0.04, green: 0.50, blue: 0.28)
  static let slow = Color(red: 0.82, green: 0.56, blue: 0.00)
  static let track = Color(white: 0.2)
  static let caption = Color(white: 0.8)

  // MARK: - Parts

  private func bar(
    _ context: GraphicsContext, _ rect: CGRect, _ color: Color, radius: CGFloat = 3
  ) {
    context.fill(
      Path(roundedRect: rect, cornerRadius: min(radius, rect.height / 2)), with: .color(color))
  }

  private func text(
    _ context: GraphicsContext, _ words: String, at point: CGPoint, size: CGFloat = 11,
    color: Color = .white, anchor: UnitPoint = .center
  ) {
    context.draw(
      Text(words).font(.system(size: size, weight: .semibold)).foregroundColor(color),
      at: point, anchor: anchor)
  }

  private func stroke(_ context: GraphicsContext, _ points: [CGPoint], _ color: Color) {
    var line = Path()
    line.addLines(points)
    context.stroke(
      line, with: .color(color),
      style: StrokeStyle(lineWidth: compact ? 1.5 : 2.5, lineCap: .round, lineJoin: .round))
  }

  // MARK: - Pulse of each lap

  func lapHeartRates(_ context: GraphicsContext, _ area: CGSize) {
    let laps =
      snapshot.pastLaps + [
        PastLap(
          number: snapshot.lapNumber, averageSpeed: nil,
          averageHeartRate: snapshot.lap.averageHeartRate)
      ]
    let rates = laps.compactMap(\.averageHeartRate)
    guard let low = rates.min(), let high = rates.max() else { return }
    let hasValues = !compact && area.height >= 56
    let below: CGFloat = compact ? 0 : 14
    let above: CGFloat = hasValues ? 13 : 0
    let room: CGFloat = area.height - below - above
    let slot: CGFloat = area.width / 6
    for (index, lap) in laps.enumerated() {
      guard let rate = lap.averageHeartRate else { continue }
      let isCurrent = index == laps.count - 1
      let middle: CGFloat = slot * (CGFloat(index) + 0.5)
      let share: Double = high - low > 0.5 ? (rate - low) / (high - low) : 1
      let height: CGFloat = room * CGFloat(0.35 + 0.65 * share)
      let top: CGFloat = area.height - below - height
      let zone = snapshot.heartRateScale?.index(rate)
      let color: Color = zone.map { zoneColor($0) } ?? Self.heartRate
      bar(
        context, CGRect(x: middle - slot * 0.4, y: top, width: slot * 0.8, height: height),
        color.opacity(isCurrent ? 1 : 0.75))
      if !compact {
        text(
          context, "\(lap.number)", at: CGPoint(x: middle, y: area.height - 6),
          color: isCurrent ? .white : Self.caption)
      }
      if hasValues { text(context, Format.integer(rate), at: CGPoint(x: middle, y: top - 7)) }
    }
  }

  // MARK: - A straight band with the target in it

  func band(
    _ context: GraphicsContext, _ area: CGSize, _ target: TargetBand?, value: Double?,
    label: (Double) -> String
  ) {
    let hasLabels = !compact && area.height >= 38
    let height: CGFloat = min(14, area.height * 0.6)
    let top: CGFloat = hasLabels ? 5 : (area.height - height) / 2
    bar(
      context, CGRect(x: 0, y: top, width: area.width, height: height), Self.track,
      radius: height / 2)
    guard let target else { return }
    let from: CGFloat = area.width * CGFloat(target.position(target.low))
    let to: CGFloat = area.width * CGFloat(target.position(target.high))
    context.fill(
      Path(CGRect(x: from, y: top, width: to - from, height: height)), with: .color(Self.target))
    if let value {
      let x: CGFloat = max(2, min(area.width - 2, area.width * CGFloat(target.position(value))))
      bar(context, CGRect(x: x - 2, y: top - 5, width: 4, height: height + 10), .white, radius: 2)
    }
    if hasLabels {
      let y: CGFloat = top + height + 12
      text(context, label(target.low), at: CGPoint(x: from + 2, y: y), anchor: .trailing)
      text(context, label(target.high), at: CGPoint(x: to - 2, y: y), anchor: .leading)
    }
  }

  // MARK: - Kilometers against the average

  func kilometers(_ context: GraphicsContext, _ area: CGSize) {
    let seconds = snapshot.history?.kilometers ?? []
    guard let speed = snapshot.averageSpeed, speed > 0.3, !seconds.isEmpty else { return }
    let average: Double = 1000 / speed
    let gaps = seconds.map { average - $0 }
    let most: Double = max(10, gaps.map { abs($0) }.max() ?? 0)
    let hasNumbers = !compact && area.height >= 44
    let room: CGFloat = area.height - (hasNumbers ? 14 : 0)
    let middle: CGFloat = room / 2
    let slot: CGFloat = area.width / CGFloat(GraphicHistory.shownKilometers)
    for (index, gap) in gaps.enumerated() {
      let height: CGFloat = max(1.5, (middle - 1) * CGFloat(abs(gap) / most))
      let x: CGFloat = slot * CGFloat(index) + slot * 0.1
      bar(
        context,
        CGRect(x: x, y: gap > 0 ? middle - height : middle, width: slot * 0.8, height: height),
        gap > 0 ? Self.pace : Self.slow, radius: 2)
    }
    context.fill(
      Path(CGRect(x: 0, y: middle - 0.5, width: area.width, height: 1)),
      with: .color(.white.opacity(0.6)))
    if hasNumbers, let count = snapshot.history?.kilometerCount {
      let y: CGFloat = area.height - 6
      text(
        context, "km \(count - gaps.count + 1)", at: CGPoint(x: 0, y: y), color: Self.caption,
        anchor: .leading)
      if gaps.count > 2 {
        text(
          context, "km \(count)", at: CGPoint(x: slot * CGFloat(gaps.count), y: y),
          color: Self.caption, anchor: .trailing)
      }
    }
  }

  // MARK: - Rate of climb, minute by minute

  func climbRates(_ context: GraphicsContext, _ area: CGSize) {
    let rates = snapshot.history?.climbRates ?? []
    guard let highest = rates.max() else { return }
    let most: Double = max(300, highest)
    let slot: CGFloat = area.width / CGFloat(GraphicHistory.shownMinutes)
    for (index, rate) in rates.enumerated() {
      let height: CGFloat = max(1.5, area.height * CGFloat(max(0, rate) / most))
      bar(
        context,
        CGRect(
          x: slot * CGFloat(index) + slot * 0.1, y: area.height - height, width: slot * 0.8,
          height: height), Self.climb.opacity(index == rates.count - 1 ? 1 : 0.55), radius: 2)
    }
    if !compact, let average = snapshot.averageAscentSpeed, average < most {
      let y: CGFloat = area.height * CGFloat(1 - average / most)
      var line = Path()
      line.move(to: CGPoint(x: 0, y: y))
      line.addLine(to: CGPoint(x: area.width, y: y))
      context.stroke(line, with: .color(.white), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
    }
  }

  // MARK: - Route

  /// The whole route's heights with the way so far, over the metres climbed
  func routeProgress(_ context: GraphicsContext, _ area: CGSize) {
    guard let route = snapshot.route, let overview = route.overview else { return }
    let hasBar = !compact && area.height >= 40
    let room: CGFloat = area.height - (hasBar ? 14 : 0)
    let line = overview.line
    if line.count > 1, let low = line.min(), let high = line.max() {
      let range: Double = max(30, high - low) * 1.12
      let step: CGFloat = area.width / CGFloat(line.count - 1)
      let points: [CGPoint] = line.enumerated().map { index, height -> CGPoint in
        let share: Double = (height - low) / range + 0.04
        return CGPoint(x: step * CGFloat(index), y: room * CGFloat(1 - share))
      }
      let share: Double = overview.total > 0 ? (route.progress ?? 0) / overview.total : 0
      let x: CGFloat = area.width * CGFloat(max(0, min(1, share)))
      var ground = Path()
      ground.addLines(points)
      ground.addLine(to: CGPoint(x: area.width, y: room))
      ground.addLine(to: CGPoint(x: 0, y: room))
      ground.closeSubpath()
      context.fill(ground, with: .color(Color(white: 0.23)))
      stroke(context, points, Color(white: 0.56))
      var walked = context
      walked.clip(to: Path(CGRect(x: 0, y: 0, width: x, height: room)))
      walked.fill(ground, with: .color(accent.opacity(0.55)))
      stroke(walked, points, accent)
      let place = min(points.count - 2, max(0, Int(x / step)))
      let within: CGFloat = x / step - CGFloat(place)
      let y: CGFloat = points[place].y + (points[place + 1].y - points[place].y) * within
      let edge: CGFloat = compact ? 3 : 6
      dot(context, at: CGPoint(x: max(edge, min(area.width - edge, x)), y: y))
    }
    if hasBar, overview.ascent > 0 {
      let done: Double = max(0, min(1, 1 - route.end.ascent / overview.ascent))
      let rect = CGRect(x: 0, y: area.height - 8, width: area.width, height: 8)
      bar(context, rect, Self.track, radius: 4)
      bar(
        context,
        CGRect(x: 0, y: rect.minY, width: max(8, area.width * CGFloat(done)), height: 8),
        Self.climb, radius: 4)
    }
  }

  func waypoints(_ context: GraphicsContext, _ area: CGSize) {
    guard let route = snapshot.route, let overview = route.overview, overview.total > 0 else {
      return
    }
    let edge: CGFloat = compact ? 3 : 7
    let width: CGFloat = area.width - 2 * edge
    let hasWords = !compact && area.height >= 44
    let middle: CGFloat = hasWords ? 24 : area.height / 2
    func x(_ metres: Double) -> CGFloat {
      edge + width * CGFloat(max(0, min(1, metres / overview.total)))
    }
    let progress = route.progress ?? 0
    let here = x(progress)
    let thick: CGFloat = compact ? 4 : 8
    bar(
      context, CGRect(x: edge, y: middle - thick / 2, width: width, height: thick), Self.track,
      radius: thick / 2)
    bar(
      context, CGRect(x: edge, y: middle - thick / 2, width: max(thick, here - edge), height: thick),
      accent, radius: thick / 2)
    let radius: CGFloat = compact ? 2.5 : 5
    let places = overview.marks.map(\.distance).filter { $0 > 1 && $0 < overview.total - 1 }
    for metres in places + [overview.total] {
      let circle = Path(
        ellipseIn: CGRect(
          x: x(metres) - radius, y: middle - radius, width: 2 * radius, height: 2 * radius))
      let isBehind = metres <= progress
      context.fill(circle, with: .color(isBehind ? accent : .black))
      context.stroke(circle, with: .color(isBehind ? accent : Color(white: 0.6)), lineWidth: 2)
    }
    dot(context, at: CGPoint(x: here, y: middle))
    guard hasWords else { return }
    let next = route.waypoint
    let goal = x(progress + next.distance)
    // At the ends the words turn inwards
    let anchor: UnitPoint = goal < area.width * 0.25 ? .leading
      : goal > area.width * 0.75 ? .trailing : .center
    let place: CGFloat = anchor == .leading ? 0 : anchor == .trailing ? area.width : goal
    text(context, next.name, at: CGPoint(x: place, y: 7), size: 12.5, anchor: anchor)
    let distance = Format.distance(next.distance)
    let away = "\(distance.text) \(distance.unit)"
    let arrival = Format.clock(snapshot.clock + next.time)
    if area.height >= 62 {
      text(context, away, at: CGPoint(x: place, y: 42), size: 12.5, anchor: anchor)
      text(
        context, "Ankunft \(arrival)", at: CGPoint(x: area.width / 2, y: area.height - 7),
        size: 12.5, color: Self.time)
    } else {
      text(context, away, at: CGPoint(x: 0, y: area.height - 6), anchor: .leading)
      text(
        context, "an \(arrival)", at: CGPoint(x: area.width, y: area.height - 6),
        color: Self.time, anchor: .trailing)
    }
  }

  // MARK: - Best power

  func bestPower(_ context: GraphicsContext, _ area: CGSize) {
    let best = snapshot.history?.bestPower ?? []
    let names = ["5 s", "1 min", "5 min", "20 min"]
    let records = snapshot.powerRecords ?? []
    let highest: Double = best.compactMap { $0 }.max() ?? 1
    let count = names.count
    for index in 0..<count {
      let watts = best.indices.contains(index) ? best[index] : nil
      let record = records.indices.contains(index) ? records[index] : nil
      let isRecord: Bool = watts != nil && record != nil && (watts ?? 0) >= (record ?? 0)
      let color: Color = isRecord ? Self.time : Self.power
      // Without records, against the highest of the day
      let share: Double = min(1, (watts ?? 0) / max(1, record ?? highest))
      if compact {
        let slot: CGFloat = area.width / CGFloat(count)
        let height: CGFloat = max(1.5, area.height * CGFloat(share))
        bar(
          context,
          CGRect(
            x: slot * (CGFloat(index) + 0.1), y: area.height - height, width: slot * 0.8,
            height: height), color, radius: 2)
        continue
      }
      let row: CGFloat = area.height / CGFloat(count)
      let middle: CGFloat = row * (CGFloat(index) + 0.5)
      let font: CGFloat = min(13, max(9, row * 0.7))
      let height: CGFloat = min(14, row * 0.62)
      let left: CGFloat = font * 3.6
      let width: CGFloat = area.width - left - font * 2.8
      text(
        context, names[index], at: CGPoint(x: 0, y: middle), size: font, color: Self.caption,
        anchor: .leading)
      let track = CGRect(x: left, y: middle - height / 2, width: width, height: height)
      bar(context, track, Self.track)
      if watts != nil {
        bar(
          context,
          CGRect(x: left, y: track.minY, width: max(3, width * CGFloat(share)), height: height),
          color)
      }
      text(
        context, Format.integer(watts), at: CGPoint(x: area.width, y: middle), size: font,
        color: isRecord ? Self.time : .white, anchor: .trailing)
    }
  }

  // MARK: - Against the last lap

  func lapRace(_ context: GraphicsContext, _ area: CGSize) {
    let now = snapshot.lap.distance
    let before = snapshot.history?.lastLapDistance
    let whole: Double = max(snapshot.lastLap?.distance ?? 0, now, before ?? 0, 1)
    let hasWords = !compact && area.height >= 58
    let row: CGFloat = area.height / 2
    let caption: CGFloat = hasWords ? 14 : 0
    let height: CGFloat = min(17, row - caption - 3)
    let lanes: [(String, Double?, Color)] = [
      ("Runde \(snapshot.lapNumber)", now, accent),
      ("Runde \(snapshot.lapNumber - 1), gleiche Zeit", before, Color(white: 0.47)),
    ]
    for (index, lane) in lanes.enumerated() {
      let top: CGFloat = row * CGFloat(index)
      if hasWords {
        text(
          context, lane.0, at: CGPoint(x: 0, y: top + 7), color: Self.caption, anchor: .leading)
      }
      let y: CGFloat = top + caption + (row - caption - height) / 2
      bar(context, CGRect(x: 0, y: y, width: area.width, height: height), Self.track)
      guard let metres = lane.1 else { continue }
      let width: CGFloat = max(3, area.width * CGFloat(min(1, metres / whole)))
      bar(context, CGRect(x: 0, y: y, width: width, height: height), lane.2)
      if !compact, height >= 13 {
        let distance = Format.distance(metres)
        text(
          context, "\(distance.text) \(distance.unit)", at: CGPoint(x: 6, y: y + height / 2),
          anchor: .leading)
      }
    }
  }

  // MARK: - Goals

  private func words(_ part: (kind: RecordingGoals.Kind, done: Double, goal: Double)) -> String {
    switch part.kind {
    case .distance:
      return "\(Format.decimal(part.done / 1000, digits: 1)) / "
        + "\(Format.decimal(part.goal / 1000, digits: 1)) km"
    case .time: return "\(Int(part.done / 60)) / \(Int(part.goal / 60)) min"
    case .ascent: return "\(Format.integer(part.done)) / \(Format.integer(part.goal)) hm"
    }
  }

  private func color(_ kind: RecordingGoals.Kind) -> Color {
    switch kind {
    case .distance: return accent
    case .time: return Self.time
    case .ascent: return Self.climb
    }
  }

  func goals(_ context: GraphicsContext, _ area: CGSize) {
    let parts = snapshot.goals?.parts(snapshot) ?? []
    guard !parts.isEmpty else {
      if !compact {
        text(
          context, "Kein Ziel geplant", at: CGPoint(x: area.width / 2, y: area.height / 2),
          size: 13, color: Self.caption)
      }
      return
    }
    guard !compact, area.height >= 80 else {
      let row: CGFloat = area.height / CGFloat(parts.count)
      for (index, part) in parts.enumerated() {
        let height: CGFloat = max(2, min(12, row - 2))
        let y: CGFloat = row * (CGFloat(index) + 0.5) - height / 2
        let share: CGFloat = CGFloat(min(1, part.done / part.goal))
        bar(context, CGRect(x: 0, y: y, width: area.width, height: height), Self.track)
        bar(
          context, CGRect(x: 0, y: y, width: max(3, area.width * share), height: height),
          color(part.kind))
      }
      return
    }
    let outer: CGFloat = min(area.height / 2, area.width * 0.27)
    let thick: CGFloat = min(10, outer * 0.19)
    let center = CGPoint(x: outer, y: area.height / 2)
    let line: CGFloat = min(32, area.height / CGFloat(parts.count))
    for (index, part) in parts.enumerated() {
      let radius: CGFloat = outer - thick / 2 - CGFloat(index) * (thick + 3)
      let share: Double = part.done / part.goal
      func ring(_ share: Double) -> Path {
        var path = Path()
        path.addArc(
          center: center, radius: radius, startAngle: .degrees(-90),
          endAngle: .degrees(-90 + 359.9 * min(1, share)), clockwise: false)
        return path
      }
      let style = StrokeStyle(lineWidth: thick, lineCap: .round)
      context.stroke(ring(1), with: .color(Self.track), style: style)
      context.stroke(ring(max(0.001, share)), with: .color(color(part.kind)), style: style)
      let x: CGFloat = outer * 2 + 10
      let middle: CGFloat =
        area.height / 2 + line * (CGFloat(index) - CGFloat(parts.count - 1) / 2)
      text(
        context, "\(Format.integer(share * 100)) %", at: CGPoint(x: x, y: middle - 6), size: 15,
        color: color(part.kind), anchor: .leading)
      text(
        context, words(part), at: CGPoint(x: x, y: middle + 8), size: 10, color: Self.caption,
        anchor: .leading)
    }
  }

  // MARK: - Pulse and pace

  func paceAndHeartRate(_ context: GraphicsContext, _ area: CGSize, minutes: Int) {
    let (points, capacity) = snapshot.series(minutes: minutes)
    let halves: [(KeyPath<TrendPoint, Double?>, Double, Color)] = [
      (\.heartRate, 15, Self.heartRate), (\.gradeAdjustedSpeed, 0.6, Self.pace),
    ]
    let gap: CGFloat = compact ? 1 : 6
    let height: CGFloat = (area.height - gap) / 2
    let end: CGFloat = compact ? 3 : 7
    // The dot at the end is drawn whole
    let inset: CGFloat = compact ? 2 : 6.5
    for (index, half) in halves.enumerated() {
      let values = points.enumerated().compactMap { place, point -> (Int, Double)? in
        point[keyPath: half.0].map { (place, $0) }
      }
      guard let low = values.map(\.1).min(), let high = values.map(\.1).max(), values.count > 1
      else { continue }
      // A calm value must not look wild
      let pad: Double = max(0, half.1 - (high - low)) / 2
      let range: Double = high - low + 2 * pad
      let top: CGFloat = (height + gap) * CGFloat(index)
      let shift = capacity - points.count
      let line: [CGPoint] = values.map { place, value -> CGPoint in
        let share: Double = (value - low + pad) / range
        let x: CGFloat = (area.width - end) * CGFloat(place + shift) / CGFloat(capacity - 1)
        return CGPoint(x: x, y: top + inset + (height - 2 * inset) * CGFloat(1 - share))
      }
      stroke(context, line, half.2)
      if let last = line.last { dot(context, at: last, color: half.2) }
    }
  }

  private func dot(_ context: GraphicsContext, at point: CGPoint, color: Color = .white) {
    let radius: CGFloat = compact ? 2 : 4.5
    for (size, fill) in [(radius + 2, Color.black), (radius, color)] {
      context.fill(
        Path(
          ellipseIn: CGRect(x: point.x - size, y: point.y - size, width: 2 * size, height: 2 * size)),
        with: .color(fill))
    }
  }
}
