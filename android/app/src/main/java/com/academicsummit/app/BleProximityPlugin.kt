package com.academicsummit.app

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanRecord
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Academic Summit BLE attendance bridge.
 * Lecturer: startAdvertising({ service, data }) broadcasts the rotating token.
 * Student: scan({ service, durationMs }) returns strongest token/RSSI observations.
 * No pairing or GATT connection is used; the existing Supabase token RPC remains authoritative.
 */
@CapacitorPlugin(
    name = "BleProximity",
    permissions = [
        Permission(alias = "bleScan", strings = [
            Manifest.permission.BLUETOOTH_SCAN,
            Manifest.permission.BLUETOOTH_CONNECT
        ]),
        Permission(alias = "bleAdvertise", strings = [
            Manifest.permission.BLUETOOTH_ADVERTISE,
            Manifest.permission.BLUETOOTH_CONNECT
        ]),
        Permission(alias = "bleLegacy", strings = [Manifest.permission.ACCESS_FINE_LOCATION])
    ]
)
class BleProximityPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())
    private var advertiser: BluetoothLeAdvertiser? = null
    private var advertiseCallback: AdvertiseCallback? = null
    private var scanner: BluetoothLeScanner? = null
    private var scanCallback: ScanCallback? = null
    private var scanFinish: Runnable? = null

    private fun adapter(): BluetoothAdapter? {
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    private fun permissionsGranted(alias: String): Boolean =
        getPermissionState(alias) == PermissionState.GRANTED

    private fun requestOrContinue(call: PluginCall, operation: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val alias = if (operation == "scan") "bleScan" else "bleAdvertise"
            if (!permissionsGranted(alias)) {
                requestPermissionForAliases(arrayOf(alias), call, "permissionsDone")
                return
            }
        } else if (operation == "scan" && !permissionsGranted("bleLegacy")) {
            requestPermissionForAliases(arrayOf("bleLegacy"), call, "permissionsDone")
            return
        }
        if (operation == "scan") performScan(call) else performAdvertising(call)
    }

    @PluginMethod
    fun isSupported(call: PluginCall) {
        val bt = adapter()
        val result = JSObject()
        result.put("supported", bt != null)
        result.put("enabled", bt?.isEnabled == true)
        result.put("canAdvertise", bt?.isMultipleAdvertisementSupported == true)
        call.resolve(result)
    }

    @PluginMethod
    fun startAdvertising(call: PluginCall) = requestOrContinue(call, "advertise")

    @SuppressLint("MissingPermission")
    private fun performAdvertising(call: PluginCall) {
        try {
            val serviceText = call.getString("service")
            val token = call.getString("data")
            if (serviceText.isNullOrBlank() || token == null || token.length !in 4..8) {
                call.reject("Invalid Bluetooth broadcast settings")
                return
            }
            val serviceUuid = try { UUID.fromString(serviceText) } catch (_: IllegalArgumentException) {
                call.reject("Invalid Bluetooth service identifier")
                return
            }
            val bt = adapter()
            if (bt == null) { call.reject("This phone does not support Bluetooth"); return }
            if (!bt.isEnabled) { call.reject("Turn Bluetooth on and try again"); return }
            val bleAdvertiser = bt.bluetoothLeAdvertiser
            if (bleAdvertiser == null) {
                call.reject("This phone cannot broadcast Bluetooth signals")
                return
            }

            stopAdvertisingInternal()
            val settings = AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
                .setConnectable(false)
                .setTimeout(0)
                .build()
            val payload = AdvertiseData.Builder()
                .setIncludeDeviceName(false)
                .setIncludeTxPowerLevel(false)
                .addServiceData(ParcelUuid(serviceUuid), token.toByteArray(StandardCharsets.US_ASCII))
                .build()

            val answered = AtomicBoolean(false)
            val callback = object : AdvertiseCallback() {
                override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
                    if (answered.compareAndSet(false, true)) call.resolve()
                }
                override fun onStartFailure(errorCode: Int) {
                    if (answered.compareAndSet(false, true)) {
                        val reason = when (errorCode) {
                            ADVERTISE_FAILED_DATA_TOO_LARGE -> "Bluetooth broadcast data is too large"
                            ADVERTISE_FAILED_TOO_MANY_ADVERTISERS -> "Too many Bluetooth broadcasts are active"
                            ADVERTISE_FAILED_ALREADY_STARTED -> "This Bluetooth broadcast is already running"
                            ADVERTISE_FAILED_FEATURE_UNSUPPORTED -> "This phone does not support Bluetooth advertising"
                            else -> "Bluetooth broadcast failed (code $errorCode)"
                        }
                        call.reject(reason)
                    }
                }
            }
            advertiser = bleAdvertiser
            advertiseCallback = callback
            bleAdvertiser.startAdvertising(settings, payload, callback)
        } catch (error: SecurityException) {
            call.reject("Bluetooth permission is missing. Allow Nearby devices and try again.")
        } catch (error: Exception) {
            call.reject("Bluetooth broadcast failed: ${error.message ?: "unknown error"}")
        }
    }

    @PluginMethod
    fun stopAdvertising(call: PluginCall) {
        stopAdvertisingInternal()
        call.resolve()
    }

    @SuppressLint("MissingPermission")
    private fun stopAdvertisingInternal() {
        try {
            val callback = advertiseCallback
            val activeAdvertiser = advertiser
            if (callback != null && activeAdvertiser != null) activeAdvertiser.stopAdvertising(callback)
        } catch (_: Exception) { }
        advertiseCallback = null
        advertiser = null
    }

    @PluginMethod
    fun scan(call: PluginCall) = requestOrContinue(call, "scan")

    @SuppressLint("MissingPermission")
    private fun performScan(call: PluginCall) {
        try {
            val serviceText = call.getString("service")
            if (serviceText.isNullOrBlank()) {
                call.reject("Invalid Bluetooth service identifier")
                return
            }
            val serviceUuid = try { ParcelUuid(UUID.fromString(serviceText)) } catch (_: IllegalArgumentException) {
                call.reject("Invalid Bluetooth service identifier")
                return
            }
            val requestedDuration = call.getInt("durationMs", 8000) ?: 8000
            val durationMs = requestedDuration.coerceIn(3000, 20000).toLong()
            val bt = adapter()
            if (bt == null) { call.reject("This phone does not support Bluetooth"); return }
            if (!bt.isEnabled) { call.reject("Turn Bluetooth on and try again"); return }
            val bleScanner = bt.bluetoothLeScanner
            if (bleScanner == null) { call.reject("Bluetooth scanning is unavailable on this phone"); return }

            stopScanInternal()
            val strongest = ConcurrentHashMap<String, Int>()
            val finished = AtomicBoolean(false)
            val firstBeaconSeen = AtomicBoolean(false)

            val finish = Runnable {
                if (finished.compareAndSet(false, true)) {
                    stopScanInternal()
                    val results = JSArray()
                    strongest.forEach { (token, rssi) ->
                        val item = JSObject()
                        item.put("token", token)
                        item.put("rssi", rssi)
                        results.put(item)
                    }
                    val response = JSObject()
                    response.put("results", results)
                    call.resolve(response)
                }
            }

            val callback = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult) {
                    val record: ScanRecord = result.scanRecord ?: return
                    val raw = record.getServiceData(serviceUuid) ?: return
                    if (raw.size < 4) return
                    val token = String(raw, StandardCharsets.US_ASCII)
                        .filter { it in 'A'..'Z' || it in '0'..'9' }
                        .take(8)
                    if (token.length < 4) return
                    strongest.compute(token) { _, old -> if (old == null || result.rssi > old) result.rssi else old }
                    // Give the scanner a short collection window after the first beacon to capture a stable RSSI.
                    if (firstBeaconSeen.compareAndSet(false, true)) main.postDelayed(finish, 2500)
                }

                override fun onScanFailed(errorCode: Int) {
                    if (finished.compareAndSet(false, true)) {
                        stopScanInternal()
                        val reason = when (errorCode) {
                            SCAN_FAILED_ALREADY_STARTED -> "A Bluetooth scan is already running"
                            SCAN_FAILED_APPLICATION_REGISTRATION_FAILED -> "Android could not register this Bluetooth scan"
                            SCAN_FAILED_FEATURE_UNSUPPORTED -> "This phone does not support the requested Bluetooth scan"
                            SCAN_FAILED_OUT_OF_HARDWARE_RESOURCES -> "Bluetooth is temporarily out of resources; try again"
                            else -> "Bluetooth scan failed (code $errorCode)"
                        }
                        call.reject(reason)
                    }
                }
            }

            scanner = bleScanner
            scanCallback = callback
            scanFinish = finish
            bleScanner.startScan(
                emptyList(),
                ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),
                callback
            )
            main.postDelayed(finish, durationMs)
        } catch (error: SecurityException) {
            call.reject("Bluetooth permission is missing. Allow Nearby devices and try again.")
        } catch (error: Exception) {
            call.reject("Bluetooth scan failed: ${error.message ?: "unknown error"}")
        }
    }

    @PluginMethod
    fun stopScan(call: PluginCall) {
        stopScanInternal()
        call.resolve()
    }

    @SuppressLint("MissingPermission")
    private fun stopScanInternal() {
        try {
            val callback = scanCallback
            val activeScanner = scanner
            if (callback != null && activeScanner != null) activeScanner.stopScan(callback)
        } catch (_: Exception) { }
        scanFinish?.let { main.removeCallbacks(it) }
        scanCallback = null
        scanner = null
        scanFinish = null
    }

    @PermissionCallback
    private fun permissionsDone(call: PluginCall) {
        val method = call.methodName
        if (method == "scan") {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && !permissionsGranted("bleLegacy")) {
                call.reject("Location permission is needed for Bluetooth scanning on this Android version")
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !permissionsGranted("bleScan")) {
                call.reject("Allow Nearby devices to scan for your lecturer")
            } else performScan(call)
        } else if (method == "startAdvertising") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !permissionsGranted("bleAdvertise")) {
                call.reject("Allow Nearby devices to broadcast the lecturer signal")
            } else performAdvertising(call)
        } else {
            call.resolve()
        }
    }

    override fun handleOnDestroy() {
        stopAdvertisingInternal()
        stopScanInternal()
        super.handleOnDestroy()
    }
}
