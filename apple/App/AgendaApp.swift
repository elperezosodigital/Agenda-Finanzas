import SwiftUI
import UserNotifications
#if os(iOS)
import BackgroundTasks
#endif

@MainActor final class Sesion: ObservableObject {
    @Published var yo: Yo?
    @Published var error: String?
    @Published var cambios = 0 // las pantallas se vuelven a cargar cuando cambia
    @Published var pagado: Pagado? // recién pagado: se ofrece adjuntar el comprobante
    struct Pagado: Identifiable { let id: Int }
    @Published var abierto: Abierto? // lo que se está editando
    @Published var viendo: Pagado? // el recibo que se está viendo
    @Published var avisos: [Aviso] = []
    @Published var hojas: [UUID] = [] // ventanas abiertas: el error se muestra en la de arriba
    struct Abierto: Identifiable { let tabla: String, numero: Int; var fecha: String? = nil; var id: String { "\(tabla)-\(numero)-\(fecha ?? "")" } }
    @Published var conectado = Credencial.token != nil

    func intentar(_ f: () async throws -> Void) async {
        do { try await f() } catch is CancellationError {} catch {
            if (error as? Falla)?.estado == 401, conectado { olvidar() }
            self.error = error.localizedDescription
        }
    }
    /// `ruta` es "entrar", o "registro" para quien llega con un código de invitación.
    func entrar(servidor: String, ruta: String, datos: [String: Any]) async {
        await intentar {
            struct Llave: Decodable { let token: String }
            Credencial.token = nil; Credencial.servidor = Cliente.direccion(servidor)
            let l: Llave = try await Cliente.pedir("POST", ruta, datos)
            Credencial.token = l.token; conectado = true
            await cargar()
        }
    }
    func cargar() async {
        guard conectado else { return }
        await intentar {
            yo = try await Cliente.pedir("GET", "yo")
            EnlaceReloj.unico.mandar()
            await leerAvisos()
            try await Avisos.programar(zona: yo?.zona)
        }
    }
    func leerAvisos() async {
        struct R: Decodable { let avisos: [Aviso] }
        if let r: R = try? await Cliente.pedir("GET", "avisos") { avisos = r.avisos }
    }
    func cambio(_ f: () async throws -> Void) async -> Bool {
        var bien = false
        await intentar { try await f(); bien = true }
        if bien { cambios += 1; await intentar { try await Avisos.programar(zona: yo?.zona) } }
        return bien
    }
    func salir() async { let _: Vacio? = try? await Cliente.pedir("POST", "salir", [:]); olvidar() }
    private func olvidar() { Credencial.token = nil; yo = nil; avisos = []; conectado = false; EnlaceReloj.unico.mandar(); Avisos.quitar() }
}

@main struct AgendaApp: App {
    @StateObject private var sesion = Sesion()
    @Environment(\.scenePhase) private var fase
    init() { EnlaceReloj.unico.activar(); UNUserNotificationCenter.current().delegate = MostrarAvisos.unico }
    var body: some Scene {
        WindowGroup {
            Group { if sesion.conectado { Principal() } else { Entrar() } }
                .environmentObject(sesion).tint(.hoja).environment(\.locale, Formato.espanol)
                .alert("Aviso", isPresented: Binding(get: { sesion.error != nil && sesion.hojas.isEmpty }, set: { if !$0 { sesion.error = nil } })) { Button("Entendido") {} } message: { Text(sesion.error ?? "") }
                .onChange(of: fase, initial: true) { _, f in
                    if f == .active { Task { await sesion.cargar(); sesion.cambios += 1 } }
                    #if os(iOS)
                    if f == .background { Avisos.pedirRepaso() }
                    #endif
                }
        }
        #if os(iOS)
        .backgroundTask(.appRefresh(Avisos.tarea)) { Avisos.pedirRepaso(); try? await Avisos.programar(zona: nil) }
        #endif
    }
}

struct Entrar: View {
    @EnvironmentObject var sesion: Sesion
    @State private var servidor = Credencial.servidor
    @State private var usuario = ""
    @State private var clave = ""
    @State private var ocupado = false
    @State private var crear = false
    @State private var codigo = ""
    @State private var nombre = ""
    var body: some View {
        Form {
            Section { Text("Su agenda y sus finanzas").font(.title2.bold()); Text("Escriba la dirección que muestra su servidor Windows, por ejemplo agenda.midominio.com o 192.168.1.20:8377.").foregroundStyle(.secondary) }
            if crear {
                Section {
                    TextField("Código de invitación", text: $codigo).autocorrectionDisabled()
                    TextField("Su nombre", text: $nombre).textContentType(.givenName)
                } footer: { Text("El código se lo da quien ya usa este servidor. Elija también un usuario y una clave de al menos 10 caracteres.") }
            }
            Section {
                TextField("Servidor", text: $servidor)
                TextField("Usuario", text: $usuario).textContentType(.username)
                SecureField("Clave", text: $clave).textContentType(crear ? .newPassword : .password)
            }
            #if os(iOS)
            .textInputAutocapitalization(.never)
            #endif
            .autocorrectionDisabled()
            Button(crear ? "Crear usuario" : "Entrar") {
                ocupado = true
                #if os(iOS)
                let aparato = UIDevice.current.model
                #else
                let aparato = "Mac"
                #endif
                var datos: [String: Any] = ["usuario": usuario, "clave": clave, "dispositivo": aparato]
                if crear { datos["codigo"] = codigo; datos["nombre"] = nombre; datos["zona"] = TimeZone.current.identifier }
                let listos = datos
                Task { await sesion.entrar(servidor: servidor, ruta: crear ? "registro" : "entrar", datos: listos); ocupado = false }
            }.disabled(ocupado || servidor.isEmpty || usuario.isEmpty || clave.isEmpty || crear && (codigo.isEmpty || nombre.isEmpty))
            Button(crear ? "Ya tengo usuario" : "Tengo un código de invitación") { crear.toggle() }
        }.formStyle(.grouped)
    }
}
