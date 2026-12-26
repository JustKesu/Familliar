export function download(filename: string, contents: string): void {
	const blob = new Blob([contents], { type: 'application/json' })
	const url = URL.createObjectURL(blob)
	const link = document.createElement('a')
	link.href = url
	link.download = filename
	link.click()
	// Safari on iPhone reads the file only after the click returns; revoked at once, the export would be empty.
	setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
