//
//  AppAnalytics.swift
//  hitohude-hero
//
//  Firebase Analytics の薄いラッパー。GoogleService-Info.plist がバンドルに無い間は
//  Firebase を初期化せず、記録もすべて何もしない(未設定のまま FirebaseApp.configure() を
//  呼ぶと起動時にクラッシュするため)。
//

import Foundation
import FirebaseCore
import FirebaseAnalytics

enum AppAnalytics {
    /// GoogleService-Info.plist があれば Firebase を初期化する。アプリ起動時に一度だけ呼ぶ。
    static func configureIfAvailable() {
        guard FirebaseApp.app() == nil,
              Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil else {
            if FirebaseApp.app() == nil { print("[Analytics] GoogleService-Info.plist not found — analytics disabled") }
            return
        }
        FirebaseApp.configure()
    }

    static var isAvailable: Bool { FirebaseApp.app() != nil }

    /// このアプリのイベント名の前置き。Firebase のプロジェクトを他のアプリと共有しているので、
    /// GA4 の一覧で見分けられるようにすべてのイベントに付ける(例: hitohude_stage_clear)。
    /// 広告収益の集計に使う標準イベント(ad_impression)だけは名前を変えない。
    static let eventPrefix = "hitohude_"

    static func log(_ name: String, parameters: [String: Any]? = nil) {
        guard isAvailable else { return }
        let full = (name == AnalyticsEventAdImpression || name.hasPrefix(eventPrefix)) ? name : eventPrefix + name
        Analytics.logEvent(full, parameters: parameters)
    }

    // 収集が止まっている間に setUserProperty しても Firebase は捨ててしまう(ゲーム側は起動直後、
    // 同意の確認が済む前に送ってくる)。最新の値を覚えておき、収集を有効にした時点で設定し直す。
    private static let lock = NSLock()
    private static var collectionEnabled = false
    private static var userProperties: [String: String?] = [:]

    static func setUserProperty(_ value: String?, forName name: String) {
        guard isAvailable else { return }
        lock.lock()
        userProperties[name] = value
        let enabled = collectionEnabled
        lock.unlock()
        if enabled { Analytics.setUserProperty(value, forName: name) }
    }

    static func setCollectionEnabled(_ enabled: Bool) {
        guard isAvailable else { return }
        Analytics.setAnalyticsCollectionEnabled(enabled)
        lock.lock()
        collectionEnabled = enabled
        let pending = enabled ? userProperties : [:]
        lock.unlock()
        for (name, value) in pending { Analytics.setUserProperty(value, forName: name) }
    }
}
