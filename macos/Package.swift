// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "ApiPubliquesFR",
    platforms: [.macOS(.v13)],
    targets: [
        .target(name: "ApiPubliquesFRCore"),
        .executableTarget(name: "ApiPubliquesFR", dependencies: ["ApiPubliquesFRCore"]),
        .testTarget(name: "ApiPubliquesFRCoreTests", dependencies: ["ApiPubliquesFRCore"]),
    ]
)
