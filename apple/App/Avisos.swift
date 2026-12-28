import Foundation
import UserNotifications
#if os(iOS)
import BackgroundTasks
import WatchConnectivity
#endif

/// Los recordatorios se programan en el propio aparato, así suenan aunque el servidor esté apagado.
/// Lo que alguien agregue desde otro aparato entra cuando esta app se abre o cuando el sistema le da un repaso.
enum Avisos {
    static let tarea = "com.elperezosodigital.agendafinanzas.recordatorios"
    static func programar(zona: String?) async throws {
        guard Credencial.token != nil else { return }
        let centro = UNUserNotificationCenter.current()
        guard try await centro.requestAuthorization(options: [.alert, .sound, .badge]) else { return }
        struct R: Decodable { let recordatorios: [Recordatorio] }
        let r: R = try await Cliente.pedir("GET", "recordatorios")
        if let zona { UserDefaults.standard.set(zona, forKey: "zona") }
        let huso = TimeZone(identifier: zona ?? UserDefaults.standard.string(forKey: "zona") ?? "") ?? .current
        centro.removeAllPendingNotificationRequests()
        for a in r.recordatorios {
            let n = a.cuando.split(whereSeparator: { "-T:".contains($0) }).compactMap { Int($0) }
            guard n.count == 5 else { continue }
            let c = UNMutableNotificationContent(); c.title = a.titulo; c.body = a.texto; c.sound = .default
            var f = DateComponents(year: n[0], month: n[1], day: n[2], hour: n[3], minute: n[4]); f.timeZone = huso
            try await centro.add(UNNotificationRequest(identifier: a.clave, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: f, repeats: false)))
        }
    }
    static func quitar() { UNUserNotificationCenter.current().removeAllPendingNotificationRequests() }
    #if os(iOS)
    static func pedirRepaso() {
        let p = BGAppRefreshTaskRequest(identifier: tarea); p.earliestBeginDate = .now.addingTimeInterval(3600)
        try? BGTaskScheduler.shared.submit(p)
    }
    #endif
}

/// Le pasa al reloj la dirección y la llave, para no escribir la clave en la muñeca.
final class EnlaceReloj: NSObject {
    static let unico = EnlaceReloj()
    #if os(iOS)
    func activar() { guard WCSession.isSupported() else { return }; WCSession.default.delegate = self; WCSession.default.activate() }
    func mandar() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        try? WCSession.default.updateApplicationContext(["servidor": Credencial.servidor, "token": Credencial.token ?? ""])
    }
    #else
    func activar() {}
    func mandar() {}
    #endif
}
#if os(iOS)
extension EnlaceReloj: WCSessionDelegate {
    func session(_ s: WCSession, activationDidCompleteWith e: WCSessionActivationState, error: Error?) { mandar() }
    func sessionDidBecomeInactive(_ s: WCSession) {}
    func sessionDidDeactivate(_ s: WCSession) { s.activate() }
}
#endif
