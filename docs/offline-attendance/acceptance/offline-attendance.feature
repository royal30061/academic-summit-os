# Acceptance suite for offline attendance. Android and iOS must pass every scenario.
# The executable version is reference/acceptance.mjs (same IDs). A platform port reimplements the SAME steps against its own store, vault and API client.
Feature: Offline attendance that is provisional until the server confirms it

  Background:
    Given a class session with a signing key, open from 09:00 to 11:00
    And a student with a unlocked credential vault

  @A01 Scenario: Checking in with no network gives a provisional record
    Given the phone is in airplane mode
    When the student checks in near the beacon at 09:30
    Then one record exists with state "pending"
    And the screen says "Checked in - pending sync" in the amber state

  @A02 Scenario: The record survives the app being killed
    Given a pending record
    When the app is killed and restarted
    Then the same record is still there with the same client id

  @A03 Scenario: Reconnecting confirms it without any tap
    Given a pending record and the phone comes back online
    When the sync runs
    Then the record state is "confirmed" and the screen is green

  @A04 Scenario: Syncing the same record twice creates no duplicates
    Given a record that has already been confirmed
    When the same record is sent again
    Then the server still holds exactly one attendance row for it

  @A05 Scenario: A second record for the same class is not counted twice
    Given the student is already confirmed for the class
    When another record with a new client id arrives for the same class
    Then the result is "duplicate" and there is still one attendance row

  @A06 Scenario: A tampered phone clock is rejected
    Given a record whose phone time is 30 minutes away from the beacon time
    When it is reconciled
    Then it is rejected with "clock_mismatch" and the screen is red

  @A07 Scenario: A check-in after the class closed is rejected
    Given a beacon time of 11:05 for a class that closed at 11:00
    When it is reconciled
    Then it is rejected with "outside_session"

  @A08 Scenario: A late sync after the lock is rejected
    Given a valid record, and the sync arrives more than 24 hours after the class closed
    When it is reconciled
    Then it is rejected with "session_locked"

  @A09 Scenario: A forged signal is rejected
    Given a record signed with the wrong key
    When it is reconciled
    Then it is rejected with "bad_signature"

  @A10 Scenario: A replayed signal with the wrong time window is rejected
    Given a valid signal whose time has been edited to a later minute
    When it is reconciled
    Then it is rejected with "bad_signature" or "stale_nonce"

  @A11 Scenario: One phone cannot check in two students
    Given student A is confirmed from device D
    When student B syncs a record from device D
    Then it is rejected with "device_reuse"

  @A12 Scenario: The class rules still apply
    Given the live level and department rules say a 200 level student cannot mark a 300 level class
    When that student's record is reconciled
    Then it is rejected with "not_eligible" and the plain reason is shown

  @A13 Scenario: A network failure keeps the record and retries with growing delays
    Given the server cannot be reached
    When the sync runs four times
    Then the record stays "pending", attempts is 4, and each wait is longer than the last up to 15 minutes

  @A14 Scenario: A server refusal is final
    Given the server rejects a record
    When the sync runs again
    Then the record is not sent again and stays "failed" with the plain reason

  @A15 Scenario: A pending record is never shown as confirmed
    Given a pending record
    Then the state shown is amber and the label says "pending sync"

  @A16 Scenario: The attendance time is the beacon time
    Given a record with a beacon time of 09:30 and a phone time of 09:31
    When it is confirmed
    Then the stored attendance time is 09:30

  @A17 Scenario: Failing the biometric or PIN creates nothing
    Given the vault refuses to unlock
    When the student tries to check in
    Then no record is written

  @A18 Scenario: Airplane mode all the way through
    Given airplane mode, a check-in, then the network returns
    Then the student sees amber, then green, and did nothing in between
