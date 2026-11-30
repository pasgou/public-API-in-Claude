import AppKit
import SwiftUI

/// Couleurs de la charte Khétys. Pour un autre émetteur, remplacez-les ici.
enum Charte {
    static let brun = Color(red: 0xAF / 255, green: 0x64 / 255, blue: 0x22 / 255)
    static let orange = Color(red: 0xF2 / 255, green: 0x8B / 255, blue: 0x30 / 255)
    static let creme = Color(red: 0xF7 / 255, green: 0xEF / 255, blue: 0xE8 / 255)
    static let encre = Color(red: 0x11 / 255, green: 0x18 / 255, blue: 0x27 / 255)
    static let gris = Color(red: 0x5F / 255, green: 0x63 / 255, blue: 0x68 / 255)
    static let filet = Color(red: 0xE2 / 255, green: 0xD8 / 255, blue: 0xCF / 255)
}

/// Bouton de l'action principale : aplat brun, texte blanc.
struct BoutonPrincipal: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 18)
            .frame(minHeight: 34)
            .background(Charte.brun.opacity(configuration.isPressed ? 0.8 : 1))
            .clipShape(RoundedRectangle(cornerRadius: 5))
    }
}

/// Bouton secondaire : contour brun, sur fond blanc.
struct BoutonSecondaire: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(Charte.encre)
            .padding(.horizontal, 14)
            .frame(minHeight: 34)
            .background(configuration.isPressed ? Charte.creme : Color.white)
            .overlay(RoundedRectangle(cornerRadius: 5).stroke(Charte.brun, lineWidth: 1))
    }
}

/// Lien discret, pour une action d'une ligne de liste.
struct BoutonLien: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(Charte.brun)
            .underline()
            .frame(minHeight: 28)
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// Bandeau supérieur à bord courbe : la vague crème, marqueur de la charte Khétys.
struct Vague: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: .zero)
        path.addLine(to: CGPoint(x: rect.maxX, y: 0))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY * 0.58))
        path.addCurve(
            to: CGPoint(x: 0, y: rect.maxY * 0.82),
            control1: CGPoint(x: rect.maxX * 0.68, y: rect.maxY * 1.18),
            control2: CGPoint(x: rect.maxX * 0.3, y: rect.maxY * 0.42)
        )
        path.closeSubpath()
        return path
    }
}

/// En-tête : logo facultatif (ressource `logo`), nom de l'application et menu Aide.
struct EnTete<Aide: View>: View {
    let titre: String
    let sousTitre: String?
    @ViewBuilder let aide: () -> Aide

    var body: some View {
        ZStack(alignment: .topLeading) {
            Vague().fill(Charte.creme)
            HStack(spacing: 12) {
                if let logo = NSImage(named: "logo") {
                    Image(nsImage: logo)
                        .resizable()
                        .scaledToFit()
                        .frame(height: 32)
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text(titre).font(.body.weight(.bold))
                    if let sousTitre {
                        Text(sousTitre).font(.caption)
                    }
                }
                .foregroundStyle(Charte.encre)
                Spacer()
                Menu("Aide", content: aide)
                    .menuStyle(.borderlessButton)
                    .fixedSize()
            }
            .padding(.horizontal, 28)
            .padding(.top, 12)
        }
        .frame(height: 78)
    }
}

/// Titre d'écran et filet double, signature graphique de la charte.
struct TitreEcran: View {
    let texte: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(texte)
                .font(.title2.weight(.bold))
                .foregroundStyle(Charte.encre)
                .fixedSize(horizontal: false, vertical: true)
            ZStack(alignment: .bottomLeading) {
                Rectangle().fill(Charte.encre.opacity(0.75)).frame(height: 1)
                Rectangle().fill(Charte.orange).frame(width: 72, height: 3)
            }
            .frame(height: 3)
        }
    }
}
