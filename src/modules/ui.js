import QRCode from "qrcode";
/**
 * ============================================================
 * VEYRA WALLET V4
 * UI Module
 * ============================================================
 */

export async function renderQR(containerSelector, address) {
  const container = document.querySelector(containerSelector)

  if (!container) {
    throw new Error(`Container not found: ${containerSelector}`)
  }

  container.innerHTML = ''

  const canvas = document.createElement('canvas')
  container.appendChild(canvas)

  await QRCode.toCanvas(canvas, address, {
    width: 190,
    margin: 1
  })
}