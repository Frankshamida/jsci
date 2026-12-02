/* ============================================================
   Joyful Sound Church - RFID reader, card number only
   Arduino Uno (or Nano) + RC522, over the USB cable

   Prints one line per card and nothing else:

       C3C8D6E4

   Uppercase hex, two characters per byte, then a newline - at 9600 baud,
   the dashboard's default. If you change the baud here, pick the same number
   in the dashboard's Baud box.

   No LCD, no LEDs, no startup text: for a desk where the board only hands
   card numbers to the browser. The dashboard reads this line exactly as it
   reads hardware/rfid-rc522's "UID:C3C8D6E4", so a card registered with one
   sketch is the same card with the other. hardware/rfid-rc522 is still the
   one to use when the board has an LCD and should show the member's name.

   ------------------------------------------------------------
   WIRING
   ------------------------------------------------------------

       RC522        Arduino Uno
       ---------    -----------
       SDA / SS  -> pin 10
       SCK       -> pin 13
       MOSI      -> pin 11
       MISO      -> pin 12
       IRQ       -> not connected
       GND       -> GND
       RST       -> pin 9
       3.3V      -> 3.3V     <-- 3.3V. NOT 5V. 5V kills the module.

   LIBRARY
       Arduino IDE -> Sketch -> Include Library -> Manage Libraries
         "MFRC522" by GithubCommunity

   Close the Arduino IDE's Serial Monitor before pressing Connect in the
   browser. A serial port can be open in only one program at a time, and the
   browser cannot open it while the Serial Monitor has it.
   ============================================================ */

#include <SPI.h>
#include <MFRC522.h>

#define SS_PIN  10   // SDA on the RC522
#define RST_PIN  9

MFRC522 reader(SS_PIN, RST_PIN);

void setup() {
  Serial.begin(9600);
  SPI.begin();
  reader.PCD_Init();
  // The library's default gain is well below the chip's maximum. Turned up,
  // the small aerial reads a card at about 30mm instead of 10mm.
  reader.PCD_SetAntennaGain(MFRC522::RxGain_max);
}

void loop() {
  // Nothing on the aerial: nothing to do.
  if (!reader.PICC_IsNewCardPresent()) return;
  if (!reader.PICC_ReadCardSerial()) return;

  for (byte i = 0; i < reader.uid.size; i++) {
    // Every byte as two characters. Without the pad, 0x0A prints as "A" and
    // the whole number shifts, so one card would read as a different card.
    if (reader.uid.uidByte[i] < 0x10) Serial.print('0');
    Serial.print(reader.uid.uidByte[i], HEX);   // HEX prints uppercase
  }
  Serial.println();

  // Let the card go. A halted card does not answer again while it stays on
  // the aerial, so holding it there prints once; lifting it and tapping
  // again prints again.
  reader.PICC_HaltA();
  reader.PCD_StopCrypto1();
}
