const ALPHA_VANTAGE_KEY = process.env.NEXT_PUBLIC_ALPHA_VANTAGE_KEY

// Search stocks
export async function searchStocks(query) {
  try {
    const response = await fetch(
      `https://www.alphavantage.co/query?function=SYMBOL_SEARCH&keywords=${query}&apikey=${ALPHA_VANTAGE_KEY}`
    )
    const data = await response.json()
    return data.bestMatches || []
  } catch (error) {
    console.error('Error searching stocks:', error)
    return []
  }
}

// Get stock quote (current price)
export async function getStockQuote(symbol) {
  try {
    const response = await fetch(
      `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${ALPHA_VANTAGE_KEY}`
    )
    const data = await response.json()
    
    // Check for API limit or error
    if (data.Note || data['Error Message']) {
      console.warn('API limit or error:', data.Note || data['Error Message'])
      return null
    }
    
    const quote = data['Global Quote']
    if (!quote || !quote['05. price']) return null
    
    return {
      symbol: quote['01. symbol'],
      price: parseFloat(quote['05. price']),
      change: parseFloat(quote['09. change']),
      changePercent: quote['10. change percent']?.replace('%', '') || '0'
    }
  } catch (error) {
    console.error('Error fetching quote:', error)
    return null
  }
}

// Get multiple stock quotes (with rate limiting)
export async function getMultipleQuotes(symbols) {
  const quotes = {}
  
  // Process in batches to avoid rate limits (Alpha Vantage: 5 calls/min free tier)
  for (let i = 0; i < symbols.length; i++) {
    const symbol = symbols[i]
    
    // Add delay between requests (avoid rate limit)
    if (i > 0) {
      await new Promise(resolve => setTimeout(resolve, 12000)) // 12 seconds between calls
    }
    
    const quote = await getStockQuote(symbol)
    if (quote) {
      quotes[symbol] = quote
    }
  }
  
  return quotes
}

// Format currency
export function formatCurrency(amount, currency = 'USD') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount)
}

// Format Indian currency
export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount)
}

// Calculate profit/loss
export function calculateProfitLoss(quantity, buyPrice, currentPrice) {
  if (!currentPrice || currentPrice === 0) {
    return {
      invested: quantity * buyPrice,
      currentValue: 0,
      profitLoss: 0,
      profitLossPercent: 0,
      hasPrice: false
    }
  }
  
  const invested = quantity * buyPrice
  const currentValue = quantity * currentPrice
  const profitLoss = currentValue - invested
  const profitLossPercent = ((profitLoss / invested) * 100).toFixed(2)
  
  return {
    invested,
    currentValue,
    profitLoss,
    profitLossPercent: parseFloat(profitLossPercent),
    hasPrice: true
  }
}

// Check if market is open (rough estimate)
export function isMarketOpen(market) {
  const now = new Date()
  const day = now.getDay() // 0 = Sunday, 6 = Saturday
  const hours = now.getHours()
  
  // Weekend check
  if (day === 0 || day === 6) return false
  
  if (market === 'US') {
    // US market: 9:30 AM - 4 PM EST (roughly)
    return hours >= 9 && hours < 16
  } else if (market === 'IN') {
    // Indian market: 9:15 AM - 3:30 PM IST
    return hours >= 9 && hours < 16
  }
  
  return false
}