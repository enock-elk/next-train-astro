/**
 * Draw a setup QR for the operator authenticator sheet.
 * Loaded only when that sheet opens.
 */
import qrcode from './qrcode-generator.js';

export function operatorQrSvg(text) {
    const qr = qrcode(0, 'M');
    qr.addData(String(text || ''));
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
