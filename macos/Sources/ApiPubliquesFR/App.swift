import AppKit
import ApiPubliquesFRCore
import SwiftUI

// MARK: - Réponses du moteur (`moteur api <commande>`)

struct Module: Decodable, Hashable {
    var module: String
    var actif: Bool
    var acces: String
}

struct Etat: Decodable {
    var version: String
    var trousseau: Bool
    var modules: [Module]
    var claudeDesktop: Bool
    var claudeCode: Bool?
}

struct Identifiants: Decodable { var issue: String }

struct TestModule: Decodable, Hashable {
    var module: String
    var niveau: String
    var message: String
}

struct Tests: Decodable { var tests: [TestModule] }

struct Branchement: Decodable {
    var claudeDesktop: String
    var claudeCode: String?
}

/// Message affiché pour un code d'erreur du moteur, sans détail technique.
func messageErreur(code: String) -> String {
    switch code {
    case "keychain_unavailable":
        return "Le trousseau macOS n'est pas accessible. Ouvrez l'app Trousseaux d'accès pour vérifier qu'il est déverrouillé, puis réessayez."
    case "helper_unavailable", "invalid_response", "incomplete_engine":
        return "Le moteur de l'application ne répond pas correctement. Réinstallez l'application."
    default:
        return "Une erreur est survenue. Réessayez, puis contactez Khétys si elle persiste."
    }
}

// MARK: - Modèle

@MainActor
final class Modele: ObservableObject {
    @Published var etat: Etat?
    @Published var chargement = true
    @Published var pageOuverte = false
    @Published var occupe = false
    @Published var alerte: String?
    @Published var confirmerRetrait = false

    let moteur = Moteur.parDefaut()
    private let cleBranchementAuto = "branchementAutomatiqueFait"

    func actualiser() async {
        do {
            etat = try await moteur.appeler(["etat"], comme: Etat.self)
        } catch {
            alerte = messageErreur(code: (error as? ErreurMoteur)?.code ?? "internal")
        }
        chargement = false
    }

    /// Premier lancement : brancher Claude Desktop (et Claude Code s'il est installé), une seule fois.
    func premierLancement() async {
        await actualiser()
        guard let etat, !etat.claudeDesktop, !UserDefaults.standard.bool(forKey: cleBranchementAuto) else { return }
        UserDefaults.standard.set(true, forKey: cleBranchementAuto)
        await brancher(silencieux: true)
    }

    /// Ouvre la page de connexion dans le navigateur et attend sa fermeture (annulable).
    func gererIdentifiants() async {
        pageOuverte = true
        defer { pageOuverte = false }
        do {
            let reponse = try await moteur.appeler(["identifiants"], comme: Identifiants.self)
            await actualiser()
            switch reponse.issue {
            case "enregistre":
                alerte = "Identifiants enregistrés dans le trousseau. Si Claude Desktop est ouvert, quittez-le puis rouvrez-le pour qu'il les utilise."
            case "expire":
                alerte = "La page de connexion a expiré (5 minutes). Recommencez quand vous êtes prêt."
            default:
                break
            }
        } catch let erreur as ErreurMoteur where erreur.code == "cancelled" {
            return
        } catch {
            alerte = messageErreur(code: (error as? ErreurMoteur)?.code ?? "internal")
        }
    }

    func annulerPage() {
        moteur.annuler()
    }

    func tester() async {
        occupe = true
        defer { occupe = false }
        do {
            let reponse = try await moteur.appeler(["tester"], comme: Tests.self)
            if reponse.tests.isEmpty {
                alerte = "Aucun identifiant enregistré : seules les sources sans clé sont actives."
            } else {
                alerte = reponse.tests.map { test in
                    let statut = test.niveau == "ok" ? "OK" : test.niveau == "warn" ? "indisponible" : "échec"
                    return "\(test.module) : \(statut)" + (test.niveau == "ok" ? "" : " — \(test.message)")
                }.joined(separator: "\n")
            }
        } catch {
            alerte = messageErreur(code: (error as? ErreurMoteur)?.code ?? "internal")
        }
    }

    func brancher(silencieux: Bool = false) async {
        occupe = true
        defer { occupe = false }
        do {
            let reponse = try await moteur.appeler(["brancher"], comme: Branchement.self)
            await actualiser()
            var lignes = ["Claude Desktop : connecteur déclaré. Quittez puis rouvrez Claude Desktop."]
            switch reponse.claudeCode {
            case "branche": lignes.append("Claude Code : connecteur déclaré.")
            case "echec": lignes.append("Claude Code : la déclaration a échoué ; voir le guide d'utilisation.")
            default: break
            }
            if !silencieux || reponse.claudeCode == "echec" { alerte = lignes.joined(separator: "\n") }
        } catch {
            alerte = messageErreur(code: (error as? ErreurMoteur)?.code ?? "internal")
        }
    }

    func retirer() async {
        occupe = true
        defer { occupe = false }
        do {
            try await moteur.executer(["retirer"])
            await actualiser()
            alerte = "Le connecteur est retiré de Claude Desktop et Claude Code. Vos identifiants restent dans le trousseau."
        } catch {
            alerte = messageErreur(code: (error as? ErreurMoteur)?.code ?? "internal")
        }
    }

    func ouvrirGuide(_ page: String) {
        guard let url = Bundle.main.url(forResource: page, withExtension: "html", subdirectory: "docs"),
              NSWorkspace.shared.open(url)
        else {
            alerte = "Ce guide n'a pas pu être ouvert. Réinstallez l'application."
            return
        }
    }

    func ouvrirSite() {
        if let url = URL(string: "https://www.khetys.com") { NSWorkspace.shared.open(url) }
    }

    func quitter() {
        NSApplication.shared.terminate(nil)
    }
}

/// Ferme l'application avec sa fenêtre, sans laisser une commande du moteur en attente.
final class Delegue: NSObject, NSApplicationDelegate {
    var moteur: Moteur?

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationWillTerminate(_ notification: Notification) {
        moteur?.annuler()
    }
}

// MARK: - Application

@main
struct ApiPubliquesFRApp: App {
    private let nom = "API publiques françaises"

    @NSApplicationDelegateAdaptor(Delegue.self) private var delegue
    @StateObject private var modele = Modele()

    var body: some Scene {
        Window(nom, id: "principale") {
            VStack(spacing: 0) {
                EnTete(titre: nom, sousTitre: "Connecteur Claude · Khétys") {
                    Button("Guide d'utilisation") { modele.ouvrirGuide("guide-utilisateur") }
                    Button("Site Khétys") { modele.ouvrirSite() }
                    Divider()
                    Button("Retirer le connecteur de Claude…") { modele.confirmerRetrait = true }
                }
                EcranPrincipal()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .padding(.horizontal, 28)
                    .padding(.bottom, 24)
            }
            .background(Color.white)
            .environmentObject(modele)
            .frame(width: 600, height: 640)
            .preferredColorScheme(.light)
            .task {
                delegue.moteur = modele.moteur
                await modele.premierLancement()
            }
            .sheet(isPresented: $modele.pageOuverte) { AttentePage().environmentObject(modele) }
            .alert(nom, isPresented: Binding(get: { modele.alerte != nil }, set: { if !$0 { modele.alerte = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(modele.alerte ?? "")
            }
            .confirmationDialog("Retirer le connecteur de Claude Desktop et Claude Code ?", isPresented: $modele.confirmerRetrait) {
                Button("Retirer", role: .destructive) { Task { await modele.retirer() } }
                Button("Annuler", role: .cancel) {}
            } message: {
                Text("Vos identifiants restent dans le trousseau. Vous pourrez rebrancher le connecteur depuis cette fenêtre.")
            }
        }
        .windowResizability(.contentSize)
        .commands {
            CommandGroup(replacing: .help) {
                Button("Guide d'utilisation") { modele.ouvrirGuide("guide-utilisateur") }
            }
        }
    }
}

// MARK: - Écrans

struct EcranPrincipal: View {
    @EnvironmentObject private var modele: Modele

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            TitreEcran(texte: "Sources officielles dans Claude")
            Text("Légifrance, Judilibre, BOFiP, Sirene, RNE (INPI), Annuaire des entreprises, BODACC, BOAMP, ratios financiers, indices INSEE, adresses, annuaire de l'administration et data.gouv.fr. Vos identifiants restent dans le trousseau de ce Mac ; Claude Desktop et Claude Code les utilisent tous deux.")
                .font(.callout)
                .foregroundStyle(Charte.gris)
                .fixedSize(horizontal: false, vertical: true)

            if modele.chargement {
                ProgressView().frame(maxWidth: .infinity)
            } else if let etat = modele.etat {
                Sources(modules: etat.modules)
                HStack(spacing: 10) {
                    Button("Gérer mes identifiants…") { Task { await modele.gererIdentifiants() } }
                        .buttonStyle(BoutonPrincipal())
                        .disabled(modele.occupe)
                    Button("Tester") { Task { await modele.tester() } }
                        .buttonStyle(BoutonSecondaire())
                        .disabled(modele.occupe)
                }
                EtatClaude(etat: etat)
            }

            Spacer()
            HStack {
                if let etat = modele.etat {
                    Text("Version \(etat.version)").font(.caption).foregroundStyle(Charte.gris)
                }
                Spacer()
                if modele.occupe { ProgressView().controlSize(.small) }
                Button("Quitter") { modele.quitter() }
                    .buttonStyle(BoutonSecondaire())
            }
        }
        .padding(.top, 8)
    }
}

struct Sources: View {
    let modules: [Module]

    var body: some View {
        VStack(spacing: 0) {
            ForEach(modules, id: \.self) { module in
                HStack {
                    Text(module.module).foregroundStyle(Charte.encre)
                    Spacer()
                    Text(libelle(module))
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .foregroundStyle(module.actif ? Color(red: 0x1F / 255, green: 0x7A / 255, blue: 0x3D / 255) : Charte.gris)
                        .background(module.actif ? Color(red: 0xE3 / 255, green: 0xF1 / 255, blue: 0xE8 / 255) : Charte.creme)
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                }
                .padding(.vertical, 7)
                Divider()
            }
        }
    }

    private func libelle(_ module: Module) -> String {
        if module.acces == "libre" { return "sans clé" }
        return module.actif ? "active" : "clé à saisir"
    }
}

struct EtatClaude: View {
    @EnvironmentObject private var modele: Modele
    let etat: Etat

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Claude").font(.headline).foregroundStyle(Charte.brun)
            Text("Claude Desktop : " + (etat.claudeDesktop ? "connecteur déclaré" : "non déclaré"))
            Text("Claude Code : " + (etat.claudeCode == nil ? "non installé" : etat.claudeCode == true ? "connecteur déclaré" : "non déclaré"))
            if !etat.claudeDesktop || etat.claudeCode == false {
                Button("Brancher Claude") { Task { await modele.brancher() } }
                    .buttonStyle(BoutonLien())
                    .disabled(modele.occupe)
            }
        }
        .font(.callout)
        .foregroundStyle(Charte.encre)
        .padding(.top, 6)
    }
}

/// Attente pendant que la page de connexion est ouverte dans le navigateur ; annulable.
struct AttentePage: View {
    @EnvironmentObject private var modele: Modele

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            TitreEcran(texte: "Page de connexion ouverte")
            Text("Votre navigateur affiche la page de connexion : un onglet par administration. Saisissez ou modifiez vos identifiants, testez-les, puis cliquez sur « Enregistrer dans le trousseau ». La page reste valable 5 minutes.")
                .fixedSize(horizontal: false, vertical: true)
                .foregroundStyle(Charte.encre)
            HStack {
                ProgressView().controlSize(.small)
                Text("En attente de la page…").foregroundStyle(Charte.gris)
                Spacer()
                Button("Annuler") { modele.annulerPage() }
                    .buttonStyle(BoutonSecondaire())
                    .keyboardShortcut(.cancelAction)
            }
        }
        .padding(28)
        .frame(width: 480)
        .background(Color.white)
    }
}
