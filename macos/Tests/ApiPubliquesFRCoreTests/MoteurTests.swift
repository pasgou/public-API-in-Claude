import Foundation
import XCTest

@testable import ApiPubliquesFRCore

/// Moteur factice : un vrai script lancé comme le vrai moteur, pour tester aussi le processus.
final class MoteurTests: XCTestCase {
    private var dossier: URL!

    override func setUpWithError() throws {
        dossier = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try FileManager.default.removeItem(at: dossier)
    }

    private func moteur(script: String) throws -> Moteur {
        let chemin = dossier.appendingPathComponent("moteur")
        try ("#!/bin/bash\n" + script).write(to: chemin, atomically: true, encoding: .utf8)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: chemin.path)
        return Moteur(executable: chemin)
    }

    private struct Reponse: Decodable { let valeurLue: String }

    private func codeErreur(_ action: () async throws -> Void) async -> String? {
        do {
            try await action()
            return nil
        } catch {
            return (error as? ErreurMoteur)?.code
        }
    }

    func testDecodesResponseAndPassesArguments() async throws {
        let moteur = try moteur(script: #"echo "{\"ok\":true,\"valeur_lue\":\"$1 $2\"}""#)
        let reponse = try await moteur.appeler(["status"], comme: Reponse.self)
        XCTAssertEqual(reponse.valeurLue, "api status")
    }

    func testScriptPrecedesApi() async throws {
        let chemin = dossier.appendingPathComponent("moteur")
        try ("#!/bin/bash\n" + #"echo "{\"ok\":true,\"valeur_lue\":\"$1|$2|$3\"}""#).write(to: chemin, atomically: true, encoding: .utf8)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: chemin.path)
        let moteur = Moteur(executable: chemin, script: URL(fileURLWithPath: "/app/dist/moteur.js"))
        let reponse = try await moteur.appeler(["etat"], comme: Reponse.self)
        XCTAssertEqual(reponse.valeurLue, "/app/dist/moteur.js|api|etat")
    }

    func testKeepsEngineErrorCode() async throws {
        let moteur = try moteur(script: #"echo '{"ok":false,"error":"code_metier"}'; exit 1"#)
        let code = await codeErreur { _ = try await moteur.appeler(["x"], comme: Reponse.self) }
        XCTAssertEqual(code, "code_metier")
    }

    func testRejectsInvalidResponse() async throws {
        let moteur = try moteur(script: "echo 'pas du JSON'")
        let code = await codeErreur { try await moteur.executer(["x"]) }
        XCTAssertEqual(code, "invalid_response")
    }

    func testReportsMissingEngine() async {
        let moteur = Moteur(executable: dossier.appendingPathComponent("absent"))
        let code = await codeErreur { try await moteur.executer(["x"]) }
        XCTAssertEqual(code, "helper_unavailable")
    }

    func testCancelInterruptsCommand() async throws {
        let moteur = try moteur(script: "exec sleep 30")
        let tache = Task { try await moteur.executer(["x"]) }
        try await Task.sleep(nanoseconds: 300_000_000)
        moteur.annuler()
        let code = await codeErreur { try await tache.value }
        XCTAssertEqual(code, "cancelled")
    }
}
