import { handleStripeWebhook } from '../../backend/entitlement.js'
import { sharedStore } from '../../backend/sharedStore.js'
import { stripeClient, stripeConfigFromEnv } from '../../backend/stripe.js'

export const POST = async (request: Request) => {
  const config = stripeConfigFromEnv()
  const stripe = config && stripeClient(config)
  return handleStripeWebhook(request, { provider: sharedStore, stripe })
}
