import { useEffect, useState } from 'react'
import './SplashScreen.css'

export default function SplashScreen({ onDone }) {
  const [phase, setPhase] = useState('visible') // 'visible' | 'fading'

  useEffect(() => {
    // Start fade after animation plays (~2.2s)
    const fadeTimer = setTimeout(() => setPhase('fading'), 2200)
    // Unmount after fade completes (~0.8s fade)
    const doneTimer = setTimeout(() => onDone(), 3000)
    return () => { clearTimeout(fadeTimer); clearTimeout(doneTimer) }
  }, [onDone])

  return (
    <div className={`splash ${phase}`}>
      {/* Rock particles burst on hit */}
      <div className="particles">
        {[...Array(8)].map((_, i) => (
          <span key={i} className={`particle p${i}`} />
        ))}
      </div>

      {/* Pickaxe — emoji rendered large, pivot at bottom-right */}
      <div className="pickaxe-wrap">
        <span className="pickaxe">⛏️</span>
      </div>

      {/* Rock SVG */}
      <div className="rock-wrap">
        <svg className="rock" viewBox="0 0 100 80" fill="none" xmlns="http://www.w3.org/2000/svg">
          <polygon points="15,70 5,40 20,15 50,8 80,18 95,45 85,70" fill="#374151" stroke="#4b5563" strokeWidth="1.5"/>
          <polygon points="20,15 35,10 50,8 40,25" fill="#4b5563" opacity="0.7"/>
          <polygon points="50,8 80,18 65,22" fill="#6b7280" opacity="0.5"/>
          {/* gold vein */}
          <path d="M25 45 Q40 35 55 48 Q70 58 80 42" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.9"/>
          <circle cx="42" cy="40" r="3" fill="#f59e0b" opacity="0.8"/>
          <circle cx="63" cy="50" r="2" fill="#fbbf24" opacity="0.9"/>
        </svg>
      </div>

      {/* Spark flash on impact */}
      <div className="spark-ring" />

      {/* Logo text */}
      <div className="splash-title">
        <span className="splash-ore">Ore</span><span className="splash-vista">Vista</span>
      </div>
      <div className="splash-sub">Stope Optimizer</div>
    </div>
  )
}
