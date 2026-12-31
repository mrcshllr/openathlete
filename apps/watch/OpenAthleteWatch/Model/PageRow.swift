import Foundation

/// A row of a data page: how many fields share it, and how high it is
struct PageRow: Codable, Hashable {
  enum Height: String, Codable, CaseIterable {
    case small = "S"
    case medium = "M"
    case large = "L"

    /// Its part of the page beside the others'
    var weight: Double {
      switch self {
      case .small: return 1
      case .medium: return 1.6
      case .large: return 2.6
      }
    }
  }

  static let maxFields = 3

  var count: Int
  var height: Height
}

/// How one field is drawn, where that differs from the usual. Plain names: one
/// only a newer app knows must not make every setting unreadable.
struct FieldStyle: Codable, Hashable {
  /// "graph" leaves the figure to the picture's header
  var display: String?
  /// What a trend covers; 0 is the whole recording
  var minutes: Int?
  /// "white", "quantity" or "zone"; else as the sport's coloured values
  var colour: String?
  /// "average" or "target", across a trend
  var line: String?

  /// "lap" or "average": the figure over a trend, instead of the current one
  var value: String?

  var isGraph: Bool { display == "graph" }
}
