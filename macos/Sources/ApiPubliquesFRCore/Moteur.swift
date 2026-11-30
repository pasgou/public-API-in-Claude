import Foundation

/// Échec d'une commande, avec le code stable renvoyé par le moteur.
public struct ErreurMoteur: Error, Equatable {
    public let code: String

    public init(code: String) {
        self.code = code
    }
}

/// Appelle le moteur embarqué, seul programme autorisé à accéder au trousseau.
/// Moteur Node : `moteur.app/Contents/MacOS/moteur` est l'exécutable Node.js, qui reçoit d'abord le chemin
/// du script `Contents/Resources/app/dist/moteur.js`, puis `api <commande>`.
public final class Moteur: @unchecked Sendable {
    private static let nom = "moteur"

    /// Moteur embarqué. `MOTEUR_HELPER` permet d'imposer un moteur factice pour les essais.
    public static func parDefaut() -> Moteur {
        if let chemin = ProcessInfo.processInfo.environment["MOTEUR_HELPER"] {
            return Moteur(executable: URL(fileURLWithPath: chemin))
        }
        let moteurApp = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/\(nom).app")
        return Moteur(
            executable: moteurApp.appendingPathComponent("Contents/MacOS/\(nom)"),
            script: moteurApp.appendingPathComponent("Contents/Resources/app/dist/moteur.js")
        )
    }

    private let executable: URL
    private let script: URL?
    private let verrou = NSLock()
    private var enCours: Process?

    /// `script` : script exécuté par le moteur Node, placé avant `api` (absent pour un moteur factice).
    public init(executable: URL, script: URL? = nil) {
        self.executable = executable
        self.script = script
    }

    /// Lance une commande et décode sa réponse.
    public func appeler<Reponse: Decodable>(_ arguments: [String], comme type: Reponse.Type) async throws -> Reponse {
        // Séparer l'appel du décodage : un `try?` englobant masquerait le code d'erreur du moteur.
        let donnees = try await lancer(arguments)
        let decodeur = JSONDecoder()
        decodeur.keyDecodingStrategy = .convertFromSnakeCase
        guard let reponse = try? decodeur.decode(type, from: donnees) else {
            throw ErreurMoteur(code: "invalid_response")
        }
        return reponse
    }

    /// Lance une commande dont seule la réussite importe.
    public func executer(_ arguments: [String]) async throws {
        _ = try await lancer(arguments)
    }

    /// Interrompt la commande en cours, par exemple une connexion annulée.
    public func annuler() {
        verrou.lock()
        let processus = enCours
        verrou.unlock()
        processus?.terminate()
    }

    private func lancer(_ arguments: [String]) async throws -> Data {
        let processus = Process()
        processus.executableURL = executable
        processus.arguments = (script.map { [$0.path] } ?? []) + ["api"] + arguments
        let sortie = Pipe()
        processus.standardOutput = sortie
        processus.standardError = FileHandle.nullDevice

        let donnees: Data = try await withCheckedThrowingContinuation { suite in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                do {
                    verrou.lock()
                    enCours = processus
                    verrou.unlock()
                    try processus.run()
                    // Lire avant d'attendre : une sortie volumineuse bloquerait le moteur.
                    let lu = sortie.fileHandleForReading.readDataToEndOfFile()
                    processus.waitUntilExit()
                    verrou.lock()
                    enCours = nil
                    verrou.unlock()
                    suite.resume(returning: lu)
                } catch {
                    verrou.lock()
                    enCours = nil
                    verrou.unlock()
                    suite.resume(throwing: ErreurMoteur(code: "helper_unavailable"))
                }
            }
        }

        if processus.terminationReason == .uncaughtSignal {
            throw ErreurMoteur(code: "cancelled")
        }
        struct Statut: Decodable { let ok: Bool; let error: String? }
        guard let statut = try? JSONDecoder().decode(Statut.self, from: donnees) else {
            throw ErreurMoteur(code: "invalid_response")
        }
        guard statut.ok else {
            throw ErreurMoteur(code: statut.error ?? "internal")
        }
        return donnees
    }
}
