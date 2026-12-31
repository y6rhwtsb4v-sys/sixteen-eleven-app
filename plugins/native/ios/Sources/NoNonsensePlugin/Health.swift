import Foundation
import Capacitor
import HealthKit

/// Reads from Apple Health. Nothing is ever written there.
final class HealthReader {
    let store = HKHealthStore()
    let active = HKQuantityType(.activeEnergyBurned)
    let resting = HKQuantityType(.basalEnergyBurned)
    let mass = HKQuantityType(.bodyMass)

    /// "YYYY-MM-DD" as the phone's own calendar day: [midnight, next midnight).
    static func interval(_ day: String) -> (Date, Date)? {
        let parts = day.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, day.count == 10 else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        guard let start = calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])),
              let end = calendar.date(byAdding: .day, value: 1, to: start) else { return nil }
        return (start, end)
    }

    static func day(of date: Date) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    private static func isNothing(_ error: Error) -> Bool {
        guard let e = error as? HKError else { return false }
        return [.errorNoData, .errorAuthorizationNotDetermined, .errorAuthorizationDenied].contains(e.code)
    }

    /// The day's total as Health itself counts it: sources that overlap (watch and phone) are not added up,
    /// and a sample that runs over midnight is shared between the two days. nil when there is no data.
    func total(_ type: HKQuantityType, _ from: Date, _ to: Date, _ done: @escaping (Result<Double?, Error>) -> Void) {
        var day = DateComponents()
        day.day = 1
        let query = HKStatisticsCollectionQuery(quantityType: type,
                                                quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: to, options: []),
                                                options: .cumulativeSum, anchorDate: from, intervalComponents: day)
        query.initialResultsHandler = { _, results, error in
            if let error = error, !Self.isNothing(error) { return done(.failure(error)) }
            let stats = results?.statistics().first { $0.startDate == from }
            done(.success(stats?.sumQuantity()?.doubleValue(for: .kilocalorie())))
        }
        store.execute(query)
    }

    func samples(_ type: HKSampleType, _ from: Date, _ to: Date, _ done: @escaping (Result<[HKSample], Error>) -> Void) {
        let predicate = HKQuery.predicateForSamples(withStart: from, end: to, options: .strictStartDate)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: [sort]) { _, found, error in
            if let error = error, !Self.isNothing(error) { return done(.failure(error)) }
            done(.success(found ?? []))
        }
        store.execute(query)
    }

    static func name(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .running: return "Run"
        case .walking: return "Walk"
        case .cycling: return "Bike ride"
        case .swimming: return "Swim"
        case .hiking: return "Hike"
        case .yoga: return "Yoga"
        case .functionalStrengthTraining, .traditionalStrengthTraining: return "Strength training"
        case .highIntensityIntervalTraining: return "Interval training"
        case .elliptical: return "Elliptical"
        case .rowing: return "Rowing"
        case .stairClimbing, .stairs: return "Stairs"
        case .coreTraining: return "Core training"
        case .pilates: return "Pilates"
        case .cardioDance, .socialDance: return "Dance"
        case .tennis: return "Tennis"
        case .soccer: return "Soccer"
        case .basketball: return "Basketball"
        case .golf: return "Golf"
        default: return "Workout"
        }
    }
}

extension NoNonsensePlugin {
    @objc func healthAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func healthRequest(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.reject("Apple Health is not available") }
        var read = Set<HKObjectType>()
        if call.getBool("burn") ?? false { read.formUnion([health.active, health.resting, HKObjectType.workoutType()]) }
        if call.getBool("weight") ?? false { read.insert(health.mass) }
        if read.isEmpty { return call.resolve(["asked": false]) }
        health.store.requestAuthorization(toShare: [], read: read) { ok, error in
            if ok { call.resolve(["asked": true]) } else { call.reject("Could not ask Apple Health", nil, error) }
        }
    }

    @objc func healthDay(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.reject("Apple Health is not available") }
        guard let day = call.getString("day"), let (from, to) = HealthReader.interval(day) else {
            return call.reject("day must be YYYY-MM-DD")
        }
        let group = DispatchGroup()
        let lock = NSLock()
        var out: [String: Any] = ["active": NSNull(), "resting": NSNull(), "workouts": [[String: Any]]()]
        var failure: Error?
        for (key, type) in [("active", health.active), ("resting", health.resting)] {
            group.enter()
            health.total(type, from, to) { result in
                lock.lock()
                switch result {
                case .success(let value): if let value = value { out[key] = value }
                case .failure(let error): failure = error
                }
                lock.unlock()
                group.leave()
            }
        }
        group.enter()
        health.samples(HKObjectType.workoutType(), from, to) { result in
            lock.lock()
            switch result {
            case .success(let found):
                let formatter = ISO8601DateFormatter()
                formatter.timeZone = .current
                out["workouts"] = found.compactMap { $0 as? HKWorkout }.map { w -> [String: Any] in
                    let kcal = w.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
                    return [
                        "name": HealthReader.name(w.workoutActivityType),
                        "kcal": kcal.map { $0 as Any } ?? NSNull(),
                        "start": formatter.string(from: w.startDate)
                    ]
                }
            case .failure(let error): failure = error
            }
            lock.unlock()
            group.leave()
        }
        group.notify(queue: .global()) {
            if let failure = failure { call.reject("Could not read Apple Health", nil, failure) } else { call.resolve(out) }
        }
    }

    @objc func healthWeights(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.reject("Apple Health is not available") }
        guard let from = call.getString("from").flatMap(HealthReader.interval),
              let to = call.getString("to").flatMap(HealthReader.interval) else {
            return call.reject("from and to must be YYYY-MM-DD")
        }
        health.samples(health.mass, from.0, to.1) { result in
            switch result {
            case .success(let found):
                let weights = found.compactMap { $0 as? HKQuantitySample }.map { s -> [String: Any] in
                    [
                        "day": HealthReader.day(of: s.startDate),
                        "kg": (s.quantity.doubleValue(for: .gramUnit(with: .kilo)) * 100).rounded() / 100,
                        "t": Int64(s.startDate.timeIntervalSince1970 * 1000)
                    ]
                }
                call.resolve(["weights": weights])
            case .failure(let error):
                call.reject("Could not read Apple Health", nil, error)
            }
        }
    }
}
