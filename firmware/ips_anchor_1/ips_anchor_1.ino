/*
 * IPS anchor 1 (iBeacon) - ESP32 / ESP32-S3
 * Flash with Arduino-ESP32 core 2.x or 3.x. No extra libraries.
 * The three anchor sketches differ ONLY in the 3 values below.
 *
 * Verified against the IPS app (src/ble.ts):
 *   - same UUID on every anchor, MAJOR tells anchors apart (app matches UUID + major)
 *   - manufacturer id MUST be 0x4C00: the library byte-swaps it, so the
 *     packet goes out as 4C 00 (Apple). 0x004C would go out as 00 4C.
 *   - the library sends the UUID little-endian; the app accepts both orders
 *   - tx power byte = calibrated RSSI at 1 m (app pre-fills it when you add the anchor)
 */

#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEBeacon.h>

// ======== per-anchor values ========
#define BEACON_MAJOR    1
#define BEACON_TX_POWER -64      // calibrated 1 m RSSI (dBm)
#define DEVICE_NAME     "IPS-A1"
// ===================================

#define BEACON_MINOR 0   // ignored by the app

// Must equal "beacon_uuid" in config/ips_config.json
#define BEACON_UUID_STR "B5B182C7-EAB1-4988-AA99-B5C1517008D9"

void setup() {
  Serial.begin(115200);
  BLEDevice::init(DEVICE_NAME);

  BLEBeacon beacon;
  beacon.setManufacturerId(0x4C00);   // sent as 4C 00 = Apple
  beacon.setProximityUUID(BLEUUID(BEACON_UUID_STR));
  beacon.setMajor(BEACON_MAJOR);
  beacon.setMinor(BEACON_MINOR);
  beacon.setSignalPower(BEACON_TX_POWER);

  BLEAdvertisementData advData;
  advData.setFlags(0x06);             // LE general discoverable, no BR/EDR
  advData.setManufacturerData(beacon.getData());

  // Name goes in the scan response (the main packet is full).
  BLEAdvertisementData scanResp;
  scanResp.setName(DEVICE_NAME);

  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->setAdvertisementData(advData);
  adv->setScanResponseData(scanResp);
  adv->setMinInterval(160);           // 160 x 0.625 ms = 100 ms -> ~10 readings/s
  adv->setMaxInterval(160);
  adv->start();

  Serial.print(DEVICE_NAME);
  Serial.println(" advertising as iBeacon (major " + String(BEACON_MAJOR) + ")");
}

void loop() {
  delay(1000);
}
