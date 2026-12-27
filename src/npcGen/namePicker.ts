/** One choice the build made, with everything it could have been: what the AI is offered before it answers. */
export interface NpcOffer {
	label: string
	count: number
	options: string[]
	/** A change: what this choice took before. */
	had?: readonly string[]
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
	private readonly asked: ReadonlyMap<string, readonly string[]>
	private readonly before = new Map<string, string[]>()

	/** `asked`: the same wishes by the label of the choice they answer. */
	constructor(wanted: readonly string[], asked: ReadonlyMap<string, readonly string[]> = new Map()) {
		this.wantedNames = wanted
		this.asked = asked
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

	/** A change: what this very choice took before. It keeps it unless the answer to this choice names something else. */
	had(label: string, names: readonly (string | undefined)[] | undefined): void {
		if (names) this.before.set(label, [...(this.before.get(label) ?? []), ...names.filter((name) => name !== undefined)])
	}

	hadAt(label: string): readonly string[] {
		return this.before.get(label) ?? []
	}

	askedAt(label: string): readonly string[] {
		return this.asked.get(label) ?? []
	}

	/** What the choice had, in the answer's order and with its new names first; a name the choice does not offer keeps its place. */
	reordered(label: string, options: readonly { name: string }[]): string[] {
		const offered = new Set(options.map((option) => nameKey(option.name)))
		const had = this.hadAt(label)
		const hadKeys = new Set(had.map(nameKey))
		const asked = this.askedAt(label)
		const repeated = asked.filter((name) => hadKeys.has(nameKey(name)))
		const repeatedKeys = new Set(repeated.map(nameKey))
		const order = [...repeated, ...had.filter((name) => offered.has(nameKey(name)) && !repeatedKeys.has(nameKey(name)))]
		return [...asked.filter((name) => !hadKeys.has(nameKey(name))), ...had.map((name) => (offered.has(nameKey(name)) ? (order.shift() ?? name) : name))]
	}

	wants(option: string | { name: string }): boolean {
		return this.wantedAt.has(nameKey(nameOf(option)))
	}

	use(option: string | { name: string }): void {
		this.used.add(nameKey(nameOf(option)))
	}

	ranked<T extends string | { name: string }>(options: readonly T[], defaults: readonly string[] = [], label = ''): T[] {
		const defaultKeys = defaults.map(nameKey)
		const had = this.hadAt(label).map(nameKey)
		const asked = had.length > 0 ? this.askedAt(label).map(nameKey) : []
		const rank = (option: T): number => {
			const key = nameKey(nameOf(option))
			const [askedAt, hadAt] = [asked.indexOf(key), had.indexOf(key)]
			// New wishes, then what the choice had and the answer repeats, then the rest of what it had.
			if (askedAt !== -1) return askedAt - (hadAt === -1 ? 3000 : 2000)
			if (hadAt !== -1) return hadAt - 1000
			const wanted = this.wantedAt.get(key)
			if (wanted !== undefined) return wanted
			const byDefault = defaultKeys.indexOf(key)
			return this.wantedNames.length + (byDefault === -1 ? defaultKeys.length : byDefault)
		}
		return [...options].sort((a, b) => rank(a) - rank(b))
	}

	pick<T extends string | { name: string }>(label: string, options: readonly T[], count: number, defaults: readonly string[] = []): T[] {
		this.offer(label, options, count)
		const picked = this.ranked(options, defaults, label).slice(0, Math.max(0, count))
		picked.forEach((option) => this.use(option))
		return picked
	}

	get offers(): NpcOffer[] {
		return [...this.offered.values()].map((offer) => (this.before.has(offer.label) ? { ...offer, had: this.hadAt(offer.label) } : offer))
	}

	/** Names asked for that no choice took. */
	get unused(): string[] {
		return this.wantedNames.filter((name, index) => !this.used.has(nameKey(name)) && this.wantedAt.get(nameKey(name)) === index)
	}
}
