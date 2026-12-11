# Store accounts checklist (Google Play now, Apple when you are ready)
Fees and policies change. Treat figures here as "check before paying".

## Google Play (needed for Android now)
- [ ] Create a Play Console developer account (one-time registration fee; I recall US$25, verify). Identity verification with a government ID and a physical Android phone.
- [ ] **Decide personal vs organisation first.** A personal account created after 13 November 2023 must run a **closed test with at least 12 testers opted in for 14 continuous days** before it can apply for production access (confirmed on Google's Play Console help page). Budget about three weeks from first upload to public launch. An organisation account avoids this but needs a D-U-N-S number (can take weeks).
- [ ] Pick the final **package name** now (for example `ng.academicsummit.app`). It cannot change after publishing. Keep your current one if the app is replacing the existing APK.
- [ ] **Signing:** use Play App Signing. Keep your own upload key; back it up in two places. Your CI already pins a signing fingerprint (`stable-key.pin`); keep using the same key or Play will treat it as a different app.
- [ ] Store listing: name, short and full description, 512 px icon, feature graphic, phone screenshots, privacy policy URL.
- [ ] **Data safety form:** you collect name, matric number, university, location (check-in), device identifier (device lock), and attendance records. Say exactly that.
- [ ] **Permissions to declare:** Bluetooth scan and advertise/connect (Android 12+), precise location (for the geofence and older Android Bluetooth scanning), notifications, foreground service if the beacon runs in the background. Each needs a plain-words reason.
- [ ] Target API level: Google raises the minimum every year. Check the current requirement before building.
- [ ] Check Google's current **developer verification** requirements for apps installed outside Play, if you keep distributing the APK directly.
- [ ] Internal testing track for your own team; closed testing track for the 12-tester requirement; keep 15 or more testers in case some drop out.

## Apple Developer (needed before any iPhone build)
- [ ] Enrol in the Apple Developer Program (annual fee; I recall US$99/year, verify). Individual or organisation; an organisation needs a D-U-N-S number and a legal entity.
- [ ] Choose the **bundle ID** (for example `ng.academicsummit.app`), reverse-DNS, final once published.
- [ ] A Mac with current Xcode is required to build and upload. There is no way around this.
- [ ] Certificates and provisioning: development and distribution certificates, an App ID with the capabilities below, provisioning profiles. Use automatic signing in Xcode unless CI needs manual.
- [ ] Capabilities: Bluetooth (central, and peripheral if an iPhone will act as the beacon), Background Modes for Bluetooth if scanning continues in the background, Push if you add notifications.
- [ ] `Info.plist` usage strings (plain words): Bluetooth, location while using the app, Face ID.
- [ ] App Store Connect record, privacy nutrition labels (same data as the Play data safety form), screenshots for required device sizes, a review account with a demo class so the reviewer can test attendance.
- [ ] TestFlight for internal and external testing before submission.
- [ ] Apple requires account deletion inside the app if users can create accounts. Check the current wording and build it.
- [ ] Known platform difference: an iPhone cannot be the Bluetooth beacon reliably in the background the way Android can. Keep the 5-digit code and QR as the iPhone fallback for lecturers.

## Both
- [ ] One privacy policy URL covering both stores.
- [ ] A support email that is monitored.
- [ ] The same API version (`openapi.yaml`, spec version 1) for both apps.
