import { PORTRAIT_MAX_LENGTH } from '../storage/character'

const PORTRAIT_SIZE = 256

/** W2: only the cropped square is kept — 256×256 JPEG, transparency filled with the theme's surface colour. */
export function renderPortrait(image: HTMLImageElement, rect: { x: number; y: number; size: number }, fill: string): string {
	const canvas = document.createElement('canvas')
	canvas.width = PORTRAIT_SIZE
	canvas.height = PORTRAIT_SIZE
	const context = canvas.getContext('2d')!
	context.fillStyle = fill
	context.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE)
	context.imageSmoothingQuality = 'high'
	context.drawImage(image, rect.x, rect.y, rect.size, rect.size, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE)
	// A noisy photo can exceed the storage cap at 0.85; a lower quality is better than a refused save.
	for (const quality of [0.85, 0.7, 0.5]) {
		const url = canvas.toDataURL('image/jpeg', quality)
		if (url.length <= PORTRAIT_MAX_LENGTH) return url
	}
	throw new Error('portrait over the storage cap at every quality')
}
