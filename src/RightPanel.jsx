// src/RightPanel.jsx
import React from 'react'

export default function RightPanel(){
  return (
    <div className="right-panel" aria-label="Right controls & CTA">
      <div className="right-card pro-card" role="region" aria-label="Pro CTA">
        <div className="pro-badge">PRO</div>
        <h4 style={{margin:0, fontSize:18}}>CFO managed Portfolio</h4>
        <p className="muted" style={{color:'#9aa0a6', marginTop:8, lineHeight:1.35}}>
          A professional solution for those looking to leave the research on crypto investments in professional expert hands.
        </p>
        <div style={{display:'flex',gap:10,marginTop:14}}>
          <button className="btn-neon" style={{flex:1}}>Activate Program</button>
          <button className="pill" style={{flex:1}}>Schedule</button>
        </div>
      </div>

      <div className="right-card exchange-card" role="region" aria-label="Exchange widget">
        <div className="exchange-tabs" role="tablist" aria-label="Exchange tabs">
          <button className="tab active">Swap</button>
          <button className="tab">Limit</button>
        </div>

        <div className="exchange-body" style={{marginTop:10}}>
          <div className="exchange-row">
            <div className="label">BTC</div>
            <div className="value">$70,000</div>
          </div>
          <div className="exchange-row muted">
            <div className="label">ETH</div>
            <div className="value">$4,300</div>
          </div>

          <div style={{marginTop:12}}>
            <button className="btn-neon" style={{width:'100%'}}>Swap</button>
          </div>
        </div>
      </div>

      <div className="right-card small-card-muted" role="region" aria-label="Insights">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <div style={{color:'#9aa0a6', fontWeight:700}}>Market insights</div>
          <div className="small-muted">2d</div>
        </div>
        <p className="muted" style={{marginTop:8, color:'#cbd5d6'}}>Quick market summary and signals to help you decide on trades.</p>
      </div>
    </div>
  )
}
