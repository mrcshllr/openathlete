import SwiftUI
import XCTest

@testable import OpenAthleteWatch

@MainActor
final class FieldPictureTests: XCTestCase {
  private let page = CGSize(width: 201, height: 189.5)

  private func size(_ fields: [DataField], slot: Int) -> CGSize {
    DataPageGrid.cellSize(slot: slot, page: DataPage(fields), in: page, cornerInset: 14)
  }

  /// The slot decides between a graphic's large and its small form
  func testCellSizes() {
    let across = size([.pace, .time, .heartRateTrend], slot: 2)
    XCTAssertEqual(across.width, 173, accuracy: 0.1)
    XCTAssertEqual(across.height, 189.5 * 2 / 3 - 14, accuracy: 0.1)
    let half = size([.heartRateTrend, .time, .pace, .distance], slot: 0)
    XCTAssertEqual(half.width, 100.5, accuracy: 0.1)
    XCTAssertEqual(half.height, 94.75, accuracy: 0.1)
  }

  /// Pictures to look at: the field picker's and the editor's
  func testPictures() throws {
    var settings = SportSettings.defaults(for: .roadBike)
    settings.colouredValues = true
    let page = DataPage([.speed, .time, .lapBars])
    let graphics = DataField.allCases.filter(\.isGraphic)
    let rows = stride(from: 0, to: graphics.count, by: 4).map {
      Array(graphics[$0..<min($0 + 4, graphics.count)])
    }
    for slot in [0, 2] {
      try keep("Auswahl Feld \(slot + 1)") {
        VStack(spacing: 4) {
          ForEach(rows, id: \.self) { row in
            HStack(spacing: 4) {
              ForEach(row) { field in
                FieldPicture(field: field, slot: slot, page: page, sport: .roadBike, settings: settings)
              }
            }
          }
        }
      }
    }
    try keep("Editor Rad") {
      PagePicture(page: page, sport: .roadBike, settings: settings, scale: 0.9)
    }
  }

  private func keep(_ name: String, @ViewBuilder _ content: () -> some View) throws {
    let renderer = ImageRenderer(content: content().padding(4).background(.gray))
    renderer.scale = 2
    let shot = XCTAttachment(image: try XCTUnwrap(renderer.uiImage))
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
