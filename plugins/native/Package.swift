// swift-tools-version: 5.9
import PackageDescription

// The name must be what Capacitor derives from "no-nonsense-native".
let package = Package(
    name: "NoNonsenseNative",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "NoNonsenseNative", targets: ["NoNonsensePlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "NoNonsensePlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/NoNonsensePlugin",
            // test helpers are compiled only into Debug builds
            swiftSettings: [.define("DEBUG", .when(configuration: .debug))])
    ]
)
