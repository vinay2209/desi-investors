'use client'
import { useAuth } from '@/contexts/AuthContext'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { 
  searchStocks, 
  getStockQuote, 
  formatCurrency, 
  formatINR,
  calculateProfitLoss,
  isMarketOpen
} from '@/lib/stockApi'

export default function Dashboard() {
  const { user, signOut } = useAuth()
  const router = useRouter()
  
  const [portfolios, setPortfolios] = useState([])
  const [selectedPortfolio, setSelectedPortfolio] = useState(null)
  const [holdings, setHoldings] = useState([])
  const [holdingsWithPrices, setHoldingsWithPrices] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingPrices, setLoadingPrices] = useState(false)
  const [error, setError] = useState('')
  
  // Add stock modal states
  const [showAddStock, setShowAddStock] = useState(false)
  const [stockSearch, setStockSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [selectedStock, setSelectedStock] = useState(null)
  const [quantity, setQuantity] = useState('')
  const [buyPrice, setBuyPrice] = useState('')
  const [buyDate, setBuyDate] = useState(new Date().toISOString().split('T')[0])
  const [market, setMarket] = useState('US')

  // Portfolio summary
  const [portfolioSummary, setPortfolioSummary] = useState({
    totalInvested: 0,
    totalCurrent: 0,
    totalProfitLoss: 0,
    totalProfitLossPercent: 0
  })

  useEffect(() => {
    if (!user) {
      router.push('/login')
    } else {
      loadPortfolios()
    }
  }, [user, router])

  useEffect(() => {
    if (holdings.length > 0) {
      fetchAllPrices()
    }
  }, [holdings])

  const loadPortfolios = async () => {
    try {
      setError('')
      
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (profileError && profileError.code === 'PGRST116') {
        const { error: insertError } = await supabase
          .from('profiles')
          .insert({
            id: user.id,
            username: user.email.split('@')[0],
            full_name: user.email.split('@')[0]
          })
        
        if (insertError) {
          console.error('Profile creation error:', insertError)
          setError('Error creating profile. Please refresh the page.')
          setLoading(false)
          return
        }
      }

      const { data: portfolioData, error: portfolioError } = await supabase
        .from('portfolios')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (portfolioError) {
        console.error('Portfolio fetch error:', portfolioError)
        throw portfolioError
      }

      if (portfolioData && portfolioData.length > 0) {
        setPortfolios(portfolioData)
        setSelectedPortfolio(portfolioData[0])
        loadHoldings(portfolioData[0].id)
      } else {
        await createDefaultPortfolio()
      }
    } catch (error) {
      console.error('Error loading portfolios:', error)
      setError('Error loading data: ' + error.message)
    } finally {
      setLoading(false)
    }
  }

  const createDefaultPortfolio = async () => {
    try {
      const { data, error } = await supabase
        .from('portfolios')
        .insert({
          user_id: user.id,
          name: 'My Portfolio',
          description: 'Default portfolio',
          is_public: false
        })
        .select()
        .single()

      if (error) {
        console.error('Portfolio creation error:', error)
        throw error
      }

      setPortfolios([data])
      setSelectedPortfolio(data)
      setLoading(false)
    } catch (error) {
      console.error('Error creating portfolio:', error)
      setError('Error creating portfolio. Please try logging out and back in.')
      setLoading(false)
    }
  }

  const loadHoldings = async (portfolioId) => {
    try {
      const { data, error } = await supabase
        .from('holdings')
        .select('*')
        .eq('portfolio_id', portfolioId)
        .order('created_at', { ascending: false })

      if (error) throw error
      setHoldings(data || [])
    } catch (error) {
      console.error('Error loading holdings:', error)
    }
  }

  const fetchAllPrices = async () => {
    setLoadingPrices(true)
    const updatedHoldings = []
    let totalInv = 0
    let totalCurr = 0

    for (const holding of holdings) {
      const quote = await getStockQuote(holding.symbol)
      
      const currentPrice = quote ? quote.price : 0
      const pl = calculateProfitLoss(holding.quantity, holding.buy_price, currentPrice)
      
      totalInv += pl.invested
      if (pl.hasPrice) {
        totalCurr += pl.currentValue
      }

      updatedHoldings.push({
        ...holding,
        currentPrice,
        ...pl,
        hasLivePrice: pl.hasPrice
      })

      await new Promise(resolve => setTimeout(resolve, 1000))
    }

    setHoldingsWithPrices(updatedHoldings)
    
    const totalPL = totalCurr - totalInv
    const totalPLPercent = totalInv > 0 ? ((totalPL / totalInv) * 100).toFixed(2) : 0

    setPortfolioSummary({
      totalInvested: totalInv,
      totalCurrent: totalCurr,
      totalProfitLoss: totalPL,
      totalProfitLossPercent: parseFloat(totalPLPercent)
    })

    setLoadingPrices(false)
  }

  const handleSearch = async (query) => {
    setStockSearch(query)
    if (query.length > 1) {
      const results = await searchStocks(query)
      setSearchResults(results)
    } else {
      setSearchResults([])
    }
  }

  const selectStock = (stock) => {
    setSelectedStock(stock)
    setStockSearch(stock['1. symbol'])
    setSearchResults([])
  }

  const addHolding = async () => {
    if (!selectedPortfolio) {
      alert('No portfolio available. Please refresh the page.')
      return
    }

    if (!selectedStock || !quantity || !buyPrice) {
      alert('Please fill all fields')
      return
    }

    try {
      const { error } = await supabase
        .from('holdings')
        .insert({
          portfolio_id: selectedPortfolio.id,
          symbol: selectedStock['1. symbol'],
          market: market,
          quantity: parseFloat(quantity),
          buy_price: parseFloat(buyPrice),
          buy_date: buyDate
        })

      if (error) throw error

      loadHoldings(selectedPortfolio.id)
      
      setShowAddStock(false)
      setStockSearch('')
      setSelectedStock(null)
      setQuantity('')
      setBuyPrice('')
      setMarket('US')
    } catch (error) {
      console.error('Error adding holding:', error)
      alert('Error adding stock: ' + error.message)
    }
  }

  const deleteHolding = async (holdingId) => {
    if (!confirm('Are you sure you want to delete this holding?')) return

    try {
      const { error } = await supabase
        .from('holdings')
        .delete()
        .eq('id', holdingId)

      if (error) throw error
      loadHoldings(selectedPortfolio.id)
    } catch (error) {
      console.error('Error deleting holding:', error)
    }
  }

  const handleSignOut = async () => {
    await signOut()
    router.push('/login')
  }

  if (!user) return null

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading your portfolio...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md">
          <div className="text-red-500 text-6xl mb-4">⚠️</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Oops! Something went wrong</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700"
          >
            Refresh Page
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Navbar */}
      <nav className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-purple-600">
            Desi Investors
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">{user.email}</span>
            <button
              onClick={handleSignOut}
              className="bg-red-500 text-white px-4 py-2 rounded-lg hover:bg-red-600 transition"
            >
              Logout
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Portfolio Summary */}
        {holdingsWithPrices.length > 0 && (
          <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-lg shadow-xl p-6 mb-6 text-white">
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-xl font-semibold">Portfolio Summary</h3>
              <button
                onClick={fetchAllPrices}
                disabled={loadingPrices}
                className="bg-white bg-opacity-20 hover:bg-opacity-30 px-4 py-2 rounded-lg text-sm font-semibold transition disabled:opacity-50"
              >
                {loadingPrices ? '⟳ Refreshing...' : '🔄 Refresh Prices'}
              </button>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <p className="text-blue-100 text-sm mb-1">Total Invested</p>
                <p className="text-2xl font-bold">
                  {formatINR(portfolioSummary.totalInvested)}
                </p>
              </div>
              <div>
                <p className="text-blue-100 text-sm mb-1">Current Value</p>
                <p className="text-2xl font-bold">
                  {portfolioSummary.totalCurrent > 0 
                    ? formatINR(portfolioSummary.totalCurrent)
                    : 'Fetching...'}
                </p>
              </div>
              <div>
                <p className="text-blue-100 text-sm mb-1">Total P&L</p>
                <p className={`text-2xl font-bold ${
                  portfolioSummary.totalProfitLoss >= 0 ? 'text-green-300' : 'text-red-300'
                }`}>
                  {portfolioSummary.totalCurrent > 0 
                    ? (portfolioSummary.totalProfitLoss >= 0 ? '+' : '') + formatINR(portfolioSummary.totalProfitLoss)
                    : 'Calculating...'}
                </p>
              </div>
              <div>
                <p className="text-blue-100 text-sm mb-1">Return %</p>
                <p className={`text-2xl font-bold ${
                  portfolioSummary.totalProfitLossPercent >= 0 ? 'text-green-300' : 'text-red-300'
                }`}>
                  {portfolioSummary.totalCurrent > 0 
                    ? (portfolioSummary.totalProfitLossPercent >= 0 ? '+' : '') + portfolioSummary.totalProfitLossPercent + '%'
                    : 'Calculating...'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Portfolio Header */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-3xl font-bold text-gray-900">
                {selectedPortfolio?.name || 'My Portfolio'}
              </h2>
              <p className="text-gray-600 mt-1">
                {holdings.length} {holdings.length === 1 ? 'holding' : 'holdings'}
              </p>
            </div>
            <button
              onClick={() => setShowAddStock(true)}
              className="bg-gradient-to-r from-blue-600 to-purple-600 text-white px-6 py-3 rounded-lg font-semibold hover:from-blue-700 hover:to-purple-700 transition shadow-lg"
            >
              + Add Stock
            </button>
          </div>
        </div>

        {/* Market Status */}
        {holdings.length > 0 && (
          <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 mb-6 rounded-r-lg">
            <div className="flex items-start">
              <div className="flex-shrink-0">
                <svg className="h-5 w-5 text-yellow-400 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="ml-3">
                <p className="text-sm text-yellow-800">
                  <strong>Weekend Notice:</strong> Markets are closed. Showing last available prices. Prices will update when markets open Monday.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Holdings */}
        {holdings.length === 0 ? (
          <div className="bg-white rounded-lg shadow-lg p-12 text-center">
            <div className="text-6xl mb-4">📊</div>
            <h3 className="text-2xl font-bold text-gray-900 mb-2">
              Your portfolio is empty
            </h3>
            <p className="text-gray-600 mb-6 max-w-md mx-auto">
              Start tracking your investments by adding stocks from Indian or US markets.
            </p>
            <button
              onClick={() => setShowAddStock(true)}
              className="bg-gradient-to-r from-blue-600 to-purple-600 text-white px-8 py-3 rounded-lg font-semibold hover:from-blue-700 hover:to-purple-700 transition shadow-lg"
            >
              Add Your First Stock
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow-lg overflow-hidden">
            {loadingPrices && (
              <div className="bg-blue-50 border-b border-blue-200 px-6 py-3">
                <p className="text-sm text-blue-800">⟳ Fetching live prices...</p>
              </div>
            )}
            
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Symbol</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Market</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qty</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Buy Price</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Current</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Value</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">P&L</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Return</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {(holdingsWithPrices.length > 0 ? holdingsWithPrices : holdings).map((holding) => (
                    <tr key={holding.id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap font-semibold text-gray-900">{holding.symbol}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                          holding.market === 'IN' ? 'bg-orange-100 text-orange-800' : 'bg-blue-100 text-blue-800'
                        }`}>
                          {holding.market === 'IN' ? '🇮🇳 India' : '🇺🇸 USA'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-gray-900">{holding.quantity}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-gray-900">
                        {holding.market === 'IN' ? formatINR(holding.buy_price) : formatCurrency(holding.buy_price)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {holding.hasLivePrice ? (
                          <span className="text-gray-900 font-medium">
                            {holding.market === 'IN' ? formatINR(holding.currentPrice) : formatCurrency(holding.currentPrice)}
                          </span>
                        ) : (
                          <span className="text-gray-400 text-sm">Loading...</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {holding.hasLivePrice ? (
                          <span className="font-semibold text-gray-900">
                            {holding.market === 'IN' ? formatINR(holding.currentValue) : formatCurrency(holding.currentValue)}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {holding.hasLivePrice ? (
                          <span className={`font-bold ${holding.profitLoss >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {holding.profitLoss >= 0 ? '+' : ''}
                            {holding.market === 'IN' ? formatINR(holding.profitLoss) : formatCurrency(holding.profitLoss)}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {holding.hasLivePrice ? (
                          <span className={`font-bold text-lg ${holding.profitLossPercent >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {holding.profitLossPercent >= 0 ? '+' : ''}{holding.profitLossPercent}%
                            {holding.profitLossPercent >= 0 ? ' 🟢' : ' 🔴'}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <button onClick={() => deleteHolding(holding.id)} className="text-red-600 hover:text-red-800 font-semibold">
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add Stock Modal */}
      {showAddStock && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg p-8 max-w-md w-full max-h-[90vh] overflow-y-auto">
            <h3 className="text-2xl font-bold mb-6">Add Stock</h3>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Market</label>
              <div className="flex gap-2">
                <button onClick={() => setMarket('US')} className={`flex-1 py-3 rounded-lg font-semibold ${market === 'US' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                  🇺🇸 USA
                </button>
                <button onClick={() => setMarket('IN')} className={`flex-1 py-3 rounded-lg font-semibold ${market === 'IN' ? 'bg-orange-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                  🇮🇳 India
                </button>
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Search Stock</label>
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => handleSearch(e.target.value)}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                placeholder={market === 'IN' ? 'RELIANCE, TCS' : 'AAPL, TSLA'}
              />
              
              {searchResults.length > 0 && (
                <div className="mt-2 border rounded-lg max-h-48 overflow-y-auto">
                  {searchResults.map((stock, i) => (
                    <div key={i} onClick={() => selectStock(stock)} className="p-3 hover:bg-blue-50 cursor-pointer border-b last:border-b-0">
                      <div className="font-semibold text-gray-900">{stock['1. symbol']}</div>
                      <div className="text-sm text-gray-600 truncate">{stock['2. name']}</div>
                    </div>
                  ))}
                </div>
              )}
              
              {selectedStock && (
                <div className="mt-2 p-3 bg-green-50 rounded-lg">
                  <div className="text-sm text-green-800">✓ Selected: <strong>{selectedStock['1. symbol']}</strong></div>
                </div>
              )}
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Quantity</label>
              <input
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                placeholder="10"
                min="0.01"
                step="0.01"
              />
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Buy Price ({market === 'IN' ? '₹' : '$'})</label>
              <input
                type="number"
                value={buyPrice}
                onChange={(e) => setBuyPrice(e.target.value)}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                placeholder={market === 'IN' ? '2500' : '150'}
                min="0.01"
                step="0.01"
              />
            </div>

            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">Buy Date</label>
              <input
                type="date"
                value={buyDate}
                onChange={(e) => setBuyDate(e.target.value)}
                max={new Date().toISOString().split('T')[0]}
                className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowAddStock(false)
                  setStockSearch('')
                  setSelectedStock(null)
                  setSearchResults([])
                }}
                className="flex-1 bg-gray-200 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={addHolding}
                disabled={!selectedStock || !quantity || !buyPrice}
                className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 rounded-lg font-semibold hover:from-blue-700 hover:to-purple-700 disabled:opacity-50 shadow-lg"
              >
                Add Stock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}