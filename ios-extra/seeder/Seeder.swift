// Test builds only. Writes the samples named in its launch arguments into the simulator's Health,
// as a source of its own. Built twice: once as the "watch", once as the "phone".
//   -seed kind:value:fromMinute:toMinute,...   minutes count from today's midnight and may be negative
//   kinds: active, resting, mass, workout
import SwiftUI
import HealthKit

@main
struct SeederApp: App {
    var body: some Scene { WindowGroup { SeederView() } }
}

struct SeederView: View {
    @State private var status = "seeding"
    var body: some View {
        Text(status).padding().task { status = await Seeder().run() }
    }
}

struct Seeder {
    let store = HKHealthStore()
    let active = HKQuantityType(.activeEnergyBurned)
    let resting = HKQuantityType(.basalEnergyBurned)
    let mass = HKQuantityType(.bodyMass)

    func run() async -> String {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-seed"), i + 1 < args.count else { return "seeded nothing" }
        let midnight = Calendar.current.startOfDay(for: Date())
        do {
            try await store.requestAuthorization(toShare: [active, resting, mass, HKObjectType.workoutType()], read: [])
            var samples: [HKSample] = []
            for item in args[i + 1].split(separator: ",") {
                let p = item.split(separator: ":")
                guard p.count == 4, let value = Double(p[1]), let a = Double(p[2]), let b = Double(p[3]) else { return "error: bad item" }
                let from = midnight.addingTimeInterval(a * 60), to = midnight.addingTimeInterval(b * 60)
                switch p[0] {
                case "active": samples.append(energy(active, value, from, to))
                case "resting": samples.append(energy(resting, value, from, to))
                case "mass":
                    samples.append(HKQuantitySample(type: mass, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: value), start: from, end: from))
                case "workout":
                    let config = HKWorkoutConfiguration()
                    config.activityType = .running
                    let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: nil)
                    try await builder.beginCollection(at: from)
                    try await builder.addSamples([energy(active, value, from, to)])
                    try await builder.endCollection(at: to)
                    _ = try await builder.finishWorkout()
                default: return "error: unknown kind"
                }
            }
            if !samples.isEmpty { try await store.save(samples) }
            return "seeded"
        } catch {
            return "error: \(error.localizedDescription)"
        }
    }

    func energy(_ type: HKQuantityType, _ kcal: Double, _ from: Date, _ to: Date) -> HKQuantitySample {
        HKQuantitySample(type: type, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: from, end: to)
    }
}
