import { createContext, useContext } from 'react'
import { DEFAULT_FEED_MAX } from '../domain/feedMax'
import type { FeedMax } from '../domain/feedMax.model'

/** The bottle limits the app provides; without a provider a component uses the defaults, so it renders alone in tests. */
export const FeedMaxContext = createContext<FeedMax>(DEFAULT_FEED_MAX)

export const useFeedMax = (): FeedMax => useContext(FeedMaxContext)
