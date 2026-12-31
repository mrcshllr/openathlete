import SwiftUI

/// The pictures of the weather, for the data pages and the weather page
extension GraphicPainter {
  static let snow = Color(red: 0.39, green: 0.82, blue: 1.00)
  static let rain = Color(red: 0.25, green: 0.58, blue: 1.00)
  static let warning = Color(red: 1.00, green: 0.62, blue: 0.04)

  static func color(_ kind: Precipitation?) -> Color { kind == .rain ? rain : snow }

  private var isOld: Bool { snapshot.weather?.age != .current }

  // MARK: - The next two hours

  func precipitation(_ context: GraphicsContext, _ area: CGSize) {
    guard let weather = snapshot.weather, let first = weather.quarters.first else { return }
    let hasTimes = !compact && area.height >= 40
    let room: CGFloat = area.height - (hasTimes ? 15 : 0)
    // A drizzle does not fill the height
    let most: Double = max(0.5, weather.quarters.map(\.precipitation).max() ?? 0)
    let slot: CGFloat = area.width / 8
    for (index, step) in weather.quarters.enumerated() {
      let falls = step.kind != nil
      let share: CGFloat = CGFloat(min(1, step.precipitation / most))
      let height: CGFloat = falls ? max(4, room * share) : 2
      bar(
        context,
        CGRect(
          x: slot * (CGFloat(index) + 0.08), y: room - height, width: slot * 0.84, height: height),
        !falls ? Color(white: 0.35) : isOld ? Color(white: 0.6) : Self.color(step.kind), radius: 2)
    }
    guard hasTimes, let last = weather.quarters.last else { return }
    let y: CGFloat = area.height - 6
    func clock(_ step: WeatherStep) -> String {
      Format.clock(Date(timeIntervalSince1970: step.time))
    }
    text(context, clock(first), at: CGPoint(x: 0, y: y), color: Self.caption, anchor: .leading)
    text(
      context, clock(last), at: CGPoint(x: area.width, y: y), color: Self.caption,
      anchor: .trailing)
    // Where it begins, if the words have room between the two
    if let start = weather.quarters.firstIndex(where: { $0.kind != nil }), (3...5).contains(start) {
      text(
        context, clock(weather.quarters[start]),
        at: CGPoint(x: slot * (CGFloat(start) + 0.5), y: y), color: .white)
    }
  }

  // MARK: - On the way ahead

  func weatherProfile(_ context: GraphicsContext, _ area: CGSize) {
    guard let route = snapshot.route, let overview = route.overview, overview.total > 0,
      overview.line.count > 1, let low = overview.line.min(), let high = overview.line.max()
    else {
      if !compact {
        text(
          context, "Nur mit einer Route", at: CGPoint(x: area.width / 2, y: area.height / 2),
          size: 13, color: Self.caption)
      }
      return
    }
    let weather = snapshot.weather
    let hasWords = !compact && area.height >= 70
    let room: CGFloat = area.height - (hasWords ? 16 : 0)
    let top: CGFloat = hasWords ? 15 : compact ? 0 : 4
    let range: Double = max(30, high - low) * 1.08
    func x(_ metres: Double) -> CGFloat {
      area.width * CGFloat(max(0, min(1, metres / overview.total)))
    }
    func y(_ altitude: Double) -> CGFloat {
      room - (room - top) * CGFloat((altitude - low) / range + 0.05)
    }
    let step: CGFloat = area.width / CGFloat(overview.line.count - 1)
    let points: [CGPoint] = overview.line.enumerated().map { index, altitude -> CGPoint in
      CGPoint(x: step * CGFloat(index), y: y(altitude))
    }
    var ground = Path()
    ground.addLines(points)
    ground.addLine(to: CGPoint(x: area.width, y: room))
    ground.addLine(to: CGPoint(x: 0, y: room))
    ground.closeSubpath()
    context.fill(ground, with: .color(Color(white: 0.3)))
    for zone in weather?.zones ?? [] {
      let color = isOld ? Color(white: 0.6) : Self.color(zone.kind)
      let rect = CGRect(x: x(zone.start), y: 0, width: x(zone.end) - x(zone.start), height: room)
      context.fill(Path(rect), with: .color(color.opacity(0.32)))
      if hasWords, rect.width >= 42 {
        text(
          context, zone.kind.title, at: CGPoint(x: rect.minX + 4, y: 7), size: 11, color: color,
          anchor: .leading)
      }
    }
    if let freezing = weather?.now?.freezingLevel, freezing > low, freezing < high {
      var line = Path()
      line.move(to: CGPoint(x: 0, y: y(freezing)))
      line.addLine(to: CGPoint(x: area.width, y: y(freezing)))
      context.stroke(
        line, with: .color(Self.snow),
        style: StrokeStyle(lineWidth: compact ? 1 : 1.5, dash: [4, 3]))
      if hasWords {
        text(
          context, "0°", at: CGPoint(x: 2, y: y(freezing) - 8), color: Self.snow, anchor: .leading)
      }
    }
    stroke(context, points, .white)
    let progress = route.progress ?? 0
    let place = CGFloat(progress / overview.total) * CGFloat(points.count - 1)
    let index = max(0, min(points.count - 2, Int(place)))
    let height: CGFloat =
      points[index].y + (points[index + 1].y - points[index].y) * (place - CGFloat(index))
    let edge: CGFloat = compact ? 3 : 6
    dot(
      context, at: CGPoint(x: max(edge, min(area.width - edge, x(progress))), y: height),
      color: Self.climb)
    if hasWords, let freezing = weather?.now?.freezingLevel {
      text(
        context, "Nullgradgrenze \(Format.integer((freezing / 10).rounded() * 10)) m",
        at: CGPoint(x: area.width / 2, y: area.height - 6), size: 11.5, color: Self.snow)
    }
  }

  // MARK: - The wind, seen by the athlete

  func wind(_ context: GraphicsContext, _ area: CGSize) {
    guard let weather = snapshot.weather, let now = weather.now else {
      if !compact {
        text(
          context, "Kein aktuelles Wetter", at: CGPoint(x: area.width / 2, y: area.height / 2),
          size: 13, color: Self.caption)
      }
      return
    }
    let from: Double = now.windDirection - (weather.course ?? 0)
    let isStrong = now.gusts >= WeatherStatus.strongGusts
    let color: Color = isOld ? Color(white: 0.6) : isStrong ? Self.warning : Self.snow
    let middle = CGPoint(x: area.width / 2, y: area.height / 2)
    guard !compact, area.height >= 92 else {
      arrow(context, at: middle, from: from, length: min(area.height, 26), color)
      return
    }
    // The words under the ring
    let radius: CGFloat = min(area.width / 2 - 8, (area.height - 18) / 2 - 8)
    let center = CGPoint(x: middle.x, y: radius + 8)
    var ring = Path()
    ring.addArc(
      center: center, radius: radius, startAngle: .zero, endAngle: .degrees(360), clockwise: false)
    context.stroke(ring, with: .color(Color(white: 0.25)), lineWidth: 8)
    var side = Path()
    side.addArc(
      center: center, radius: radius, startAngle: .degrees(from - 90 - 24),
      endAngle: .degrees(from - 90 + 24), clockwise: false)
    context.stroke(side, with: .color(color), style: StrokeStyle(lineWidth: 8, lineCap: .round))
    // Up is where the athlete goes; standing, it is north
    if weather.course == nil {
      text(context, "N", at: CGPoint(x: center.x, y: center.y - radius), size: 14)
    } else {
      var tip = Path()
      tip.move(to: CGPoint(x: center.x, y: center.y - radius - 6))
      tip.addLine(to: CGPoint(x: center.x - 6, y: center.y - radius + 6))
      tip.addLine(to: CGPoint(x: center.x + 6, y: center.y - radius + 6))
      tip.closeSubpath()
      context.fill(tip, with: .color(.white))
    }
    let angle: Double = from * .pi / 180
    arrow(
      context,
      at: CGPoint(
        x: center.x + (radius - 8) * CGFloat(sin(angle)),
        y: center.y - (radius - 8) * CGFloat(cos(angle))), from: from, length: 22, .white)
    let figure: CGFloat = min(44, radius * 0.8)
    if radius >= 48 {
      text(
        context, "BÖEN", at: CGPoint(x: center.x, y: center.y - figure * 0.72), size: 11,
        color: Self.caption)
    }
    context.draw(
      Text(Format.integer(now.gusts))
        .font(.system(size: figure, weight: .semibold, design: .rounded))
        .foregroundColor(isOld ? .gray : isStrong ? Self.warning : .white), at: center)
    text(
      context, "km/h", at: CGPoint(x: center.x, y: center.y + figure * 0.62), size: 11,
      color: Self.caption)
    if radius >= 48 {
      text(
        context, "Wind \(Format.integer(now.wind))",
        at: CGPoint(x: center.x, y: center.y + figure * 0.62 + 14), size: 11)
    }
    text(
      context, weather.windFrom, at: CGPoint(x: area.width / 2, y: area.height - 7), size: 13.5,
      color: color)
  }

  /// Its tip points where the wind blows to
  private func arrow(
    _ context: GraphicsContext, at center: CGPoint, from: Double, length: CGFloat, _ color: Color
  ) {
    var turned = context
    turned.translateBy(x: center.x, y: center.y)
    turned.rotate(by: .degrees(from + 180))
    var path = Path()
    path.move(to: CGPoint(x: 0, y: -length / 2))
    path.addLine(to: CGPoint(x: length * 0.36, y: length / 2))
    path.addLine(to: CGPoint(x: 0, y: length * 0.26))
    path.addLine(to: CGPoint(x: -length * 0.36, y: length / 2))
    path.closeSubpath()
    turned.fill(path, with: .color(color))
  }

  // MARK: - The watch's own barometer

  func pressure(_ context: GraphicsContext, _ area: CGSize, _ trend: PressureTrend, _ color: Color)
  {
    let values = trend.points.map(\.pressure)
    guard values.count > 1, let low = values.min(), let high = values.max(),
      let first = trend.points.first, let last = trend.points.last, last.time > first.time
    else { return }
    let room: CGFloat = area.height - 15
    // Steady pressure must not look wild
    let range: Double = max(3, high - low)
    let middle: Double = (high + low) / 2
    let line: [CGPoint] = trend.points.map { point -> CGPoint in
      let share: Double = (point.time - first.time) / (last.time - first.time)
      let above: Double = (point.pressure - middle) / range + 0.5
      return CGPoint(
        x: (area.width - 6) * CGFloat(share), y: 6 + (room - 12) * CGFloat(1 - above))
    }
    stroke(context, line, color)
    if let end = line.last { dot(context, at: end) }
    let y: CGFloat = area.height - 6
    text(
      context, Format.clock(Date(timeIntervalSince1970: first.time)), at: CGPoint(x: 0, y: y),
      color: Self.caption, anchor: .leading)
    text(
      context, "jetzt", at: CGPoint(x: area.width, y: y), color: Self.caption, anchor: .trailing)
  }
}

extension WeatherStatus.Stop {
  /// "Gipfel 15:05 −8°, 65 km/h"
  var words: String {
    "\(name) \(Format.clock(arrival)) \(WeatherStatus.degrees(weather.temperature)), "
      + "\(Format.integer(weather.gusts)) km/h"
  }
}
