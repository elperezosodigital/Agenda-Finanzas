import AppIntents

struct ApuntarIntent: AppIntent {
    static let title: LocalizedStringResource = "Apuntar"
    static let description = IntentDescription("Guarda un apunte en su agenda.")
    @Parameter(title: "Apunte", requestValueDialog: "¿Qué desea apuntar?") var texto: String
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let r: Frase = try await Cliente.pedir("POST", "siri/nota", ["texto": texto])
        return .result(dialog: "\(r.texto)")
    }
}
struct HoyIntent: AppIntent {
    static let title: LocalizedStringResource = "Qué tengo hoy"
    static let description = IntentDescription("Dice los eventos y pagos de hoy.")
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let r: Frase = try await Cliente.pedir("GET", "siri/hoy")
        return .result(dialog: "\(r.texto)")
    }
}
struct Frases: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: HoyIntent(), phrases: ["Qué tengo hoy en \(.applicationName)", "Mis eventos de hoy en \(.applicationName)", "Eventos del día en \(.applicationName)"], shortTitle: "Qué tengo hoy", systemImageName: "calendar")
        AppShortcut(intent: ApuntarIntent(), phrases: ["Apuntar en \(.applicationName)", "Nuevo apunte en \(.applicationName)", "Anotar en \(.applicationName)"], shortTitle: "Apuntar", systemImageName: "square.and.pencil")
    }
}
