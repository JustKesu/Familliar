import { useState } from 'react'
import CharacterManager from './CharacterManager'
import { RollsNavSlot } from './dice/RollUi'
import FlameBackground from './app/FlameBackground'
import IntroOverlay from './app/IntroOverlay'
import { AppHeader } from './app/AppHeader'
import { lazyView } from './app/lazyView'
import { useRoute } from './navigation/useRoute'
import type { CharacterRoute } from './navigation/route'

const DmPage = lazyView(() => import('./dm/DmPage').then((module) => module.DmPage))
const MarkupDemo = lazyView(() => import('./MarkupDemo').then((module) => module.default))

function App() {
	const [route, navigate] = useRoute()
	const [rollsSlot, setRollsSlot] = useState<HTMLElement | null>(null)
	/* Every other route belongs to CharacterManager — it never sees 'markup-demo' (D151) or 'dm' (D432). */
	const characterRoute: CharacterRoute = route.view === 'markup-demo' || route.view === 'dm' ? { view: 'list' } : route

	return (
		<>
			<FlameBackground />
			<AppHeader route={route} navigate={navigate} rollsSlotRef={setRollsSlot} />

			<RollsNavSlot.Provider value={rollsSlot}>
				{route.view === 'markup-demo' ? (
					<MarkupDemo />
				) : route.view === 'dm' && route.newNpc ? (
					<CharacterManager route={route} navigate={navigate} />
				) : route.view === 'dm' ? (
					<DmPage
						route={route}
						navigate={navigate}
						npcs={<CharacterManager route={route} navigate={navigate} />}
						sheet={(id) => (
							<CharacterManager
								route={{ view: 'sheet', id }}
								navigate={(next, options) => {
									const fight = typeof route.encounter === 'object' ? route.encounter.id : undefined
									navigate(next.view === 'edit' || next.view === 'level-up' ? { ...next, fight } : next, options)
								}}
							/>
						)}
					/>
				) : (
					<CharacterManager route={characterRoute} navigate={navigate} />
				)}
			</RollsNavSlot.Provider>
			<IntroOverlay />
		</>
	)
}

export default App
