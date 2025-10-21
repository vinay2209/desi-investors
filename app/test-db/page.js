'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export default function TestDB() {
  const [status, setStatus] = useState('Testing connection...')

  useEffect(() => {
    async function testConnection() {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .limit(1)
        
        if (error) throw error
        setStatus('✅ Database connected successfully!')
      } catch (error) {
        setStatus('❌ Error: ' + error.message)
      }
    }
    testConnection()
  }, [])

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-900">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4 text-white">Database Test</h1>
        <p className="text-2xl text-green-400">{status}</p>
      </div>
    </div>
  )
}