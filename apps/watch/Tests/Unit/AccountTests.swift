import XCTest

@testable import OpenAthleteWatch

final class AccountTests: XCTestCase {
  func testLooksForTheAPIBehindTheWebAppsAddress() {
    XCTAssertEqual(Account.apiAddress("https://example.org"), "https://example.org/api")
    XCTAssertEqual(Account.apiAddress(" example.org/ "), "example.org/api")
  }

  func testLeavesTheAPIsOwnAddressAlone() {
    XCTAssertNil(Account.apiAddress("https://example.org/api"))
    XCTAssertNil(Account.apiAddress("https://example.org/API/"))
    XCTAssertNil(Account.apiAddress(" "))
  }
}
