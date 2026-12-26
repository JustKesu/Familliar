/** One choice the build made, with everything it could have been: what the AI is offered before it answers. */
export interface NpcOffer {
	label: string
	count: number
	options: string[]
}

/** D495: the weapon of the Weapon Master feat. */
export const WEAPON_MASTER_LABEL = 'Weapon mastery from Weapon Master'

export const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-z0-9+]/g, '')

const nameOf = (option: string | { name: string }): string => (typeof option === 'string' ? option : option.name)

/** D466: every choice of the build goes through here: wanted names first, in the order asked, then `defaults`, then the pool's own order. */
export class NamePicker {
	private readonly wantedAt = new Map<string, number>()
	private readonly wantedNames: readonly string[]
	private readonly used = new Set<string>()
	private readonly offered = new Map<string, NpcOffer>()

	constructor(wanted: readonly string[]) {
		this.wantedNames = wanted
		wanted.forEach((name, index) => {
			const key = nameKey(name)
			if (key !== '' && !this.wantedAt.has(key)) this.wantedAt.set(key, index)
		})
	}

	offer(label: string, options: readonly (string | { name: string })[], count: number): void {
		if (count <= 0 || options.length === 0) return
		const known = this.offered.get(label)
		this.offered.set(label, { label, count: (known?.count ?? 0) + count, options: [...new Set([...(known?.options ?? []), ...options.map(nameOf)])] })
	}

	wants(option: string | { name: string }): boolean {
		return this.wantedAt.has(nameKey(nameOf(option)))
	}

	use(option: string | { name: string }): void {
		this.used.add(nameKey(nameOf(option)))
	}

	ranked<T extends string | { name: string }>(options: readonly T[], defaults: readonly string[] = []): T[] {
		const defaultKeys = defaults.map(nameKey)
		const rank = (option: T): number => {
			const key = nameKey(nameOf(option))
			const wanted = this.wantedAt.get(key)
			if (wanted !== undefined) return wanted
			const byDefault = defaultKeys.indexOf(key)
			return this.wantedNames.length + (byDefault === -1 ? defaultKeys.length : byDefault)
		}
		return [...options].sort((a, b) => rank(a) - rank(b))
	}

	pick<T extends string | { name: string }>(label: string, options: readonly T[], count: number, defaults: readonly string[] = []): T[] {
		this.offer(label, options, count)
		const picked = this.ranked(options, defaults).slice(0, Math.max(0, count))
		picked.forEach((option) => this.use(option))
		return picked
	}

	get offers(): NpcOffer[] {
		return [...this.offered.values()]
	}

	/** Names asked for that no choice took. */
	get unused(): string[] {
		return this.wantedNames.filter((name, index) => !this.used.has(nameKey(name)) && this.wantedAt.get(nameKey(name)) === index)
	}
}
