import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
// import './index.css' // 如果你没有创建 index.css，请务必注释掉这一行，否则也会报错！

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)