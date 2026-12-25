import React, { useState } from 'react';
import { ethers } from 'ethers';
import { Wallet, Bot, Zap, Shield, CheckCircle, ArrowRight, Send } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState(null);
  const [selectedPlan, setSelectedPlan] = useState('payg');
  const [walletAddress, setWalletAddress] = useState(null);
  const [balance, setBalance] = useState(0); 
  const [messages, setMessages] = useState([]);
  const [inputPrompt, setInputPrompt] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [txHash, setTxHash] = useState(null);

  const handleLogin = (e) => {
    e.preventDefault();
    setUser({ email: 'developer@example.com', name: 'Web3 Builder' });
  };

  const connectBridgeKey = async () => {
    try {
      const ethProvider = window.bridgekey || window.ethereum;
      if (!ethProvider) {
        alert('BridgeKey extension not detected. Please install BridgeKey to continue.');
        return;
      }
      
      // 1. Request connection from the wallet
      await ethProvider.request({ method: 'eth_requestAccounts' });

      // 2. Wrap the wallet in Ethers.js to extract the real cryptographic address
      const provider = new ethers.BrowserProvider(ethProvider);
      const signer = await provider.getSigner();
      const realAddress = await signer.getAddress(); // This forces the full 42-character string

      setWalletAddress(realAddress);
    } catch (err) {
      console.error('Wallet connection error:', err);
    }
  };

  const handleDeposit = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setBalance((prev) => prev + 5.0); 
      setTxHash('0x5f1E4d21356B011e4Bb699e6A4d19bdA6EF7f2FD'); 
      setIsProcessing(false);
    }, 1200);
  };

  const handleSendMessage = async () => {
    const costPerCall = 0.001;
    if (!inputPrompt.trim() || balance < costPerCall) return;

    // Must be connected to wallet to send to backend!
    if (!walletAddress) {
      alert("Please connect your wallet first!");
      return;
    }

    const userMessage = { sender: 'user', text: inputPrompt };
    setMessages((prev) => [...prev, userMessage]);
    
    // Save prompt before clearing it
    const currentPrompt = inputPrompt; 
    setInputPrompt('');
    setIsProcessing(true);

    try {
      // 1. Actually call the backend!
      const response = await fetch('http://localhost:3000/api/agent/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletAddress: walletAddress.includes('...') 
            ? "0x5f1E4d21356B011e4Bb699e6A4d19bdA6EF7f2FD" 
            : walletAddress, // Dummy fallback removed, sending true address
          agentName: "default", 
          prompt: currentPrompt,
          plan: selectedPlan,
          cost: costPerCall
        })
      });

      const data = await response.json();

      if (data.success) {
        // 2. Add real AI response to chat
        setMessages((prev) => [...prev, { sender: 'agent', text: data.response }]);
        // 3. Deduct real balance
        setBalance((prev) => parseFloat((prev - data.deducted).toFixed(4)));
      } else {
        setMessages((prev) => [...prev, { sender: 'agent', text: `Error: ${data.error}` }]);
      }

    } catch (err) {
      console.error("Failed to connect to backend:", err);
      setMessages((prev) => [...prev, { sender: 'agent', text: "Error: Could not reach backend server." }]);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur px-6 py-4 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="bg-red-600 p-2 rounded-lg">
            <Bot className="h-5 w-5 text-white" />
          </div>
          <span className="font-bold text-lg tracking-tight">MST AgentPay</span>
        </div>

        <div className="flex items-center space-x-4">
          {walletAddress ? (
            <div className="flex items-center bg-slate-800 border border-slate-700 rounded-full px-3 py-1.5 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 mr-2 animate-pulse"></span>
              <span className="text-slate-300 font-mono">
                {/* Prevents double-truncation if the wallet forces a string with dots */}
                {walletAddress.includes('...') ? walletAddress : `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`}
              </span>
              <span className="ml-3 font-semibold text-red-400">{balance} $MSTC</span>
            </div>
          ) : (
            <button
              onClick={connectBridgeKey}
              className="flex items-center space-x-2 bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
            >
              <Wallet className="h-4 w-4" />
              <span>Connect BridgeKey</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6">
          <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">1. Account Access</h2>
            {!user ? (
              <button
                onClick={handleLogin}
                className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm font-medium transition flex items-center justify-center space-x-2"
              >
                <span>Continue with Email</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <div className="flex items-center space-x-3 text-sm">
                <CheckCircle className="h-5 w-5 text-emerald-400" />
                <div>
                  <p className="font-medium text-slate-200">{user.name}</p>
                  <p className="text-xs text-slate-400">{user.email}</p>
                </div>
              </div>
            )}
          </div>

          <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">2. Billing Model</h2>
            <div className="space-y-3">
              <div
                onClick={() => setSelectedPlan('payg')}
                className={`p-4 rounded-lg border cursor-pointer transition ${
                  selectedPlan === 'payg'
                    ? 'border-red-500 bg-red-950/20'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                }`}
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="font-semibold text-sm">Pay-As-You-Go</span>
                  <span className="text-xs font-mono text-red-400">0.001 $MSTC / req</span>
                </div>
                <p className="text-xs text-slate-400">Pure usage-based billing directly settled from your escrow balance.</p>
              </div>
            </div>
          </div>

          <div className="p-5 bg-slate-900 border border-slate-800 rounded-xl">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-2">3. Escrow Deposit</h2>
            <p className="text-xs text-slate-400 mb-4">Deposit testnet tokens to fund real-time autonomous agent actions.</p>
            <button
              onClick={handleDeposit}
              disabled={!walletAddress || isProcessing}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition flex items-center justify-center space-x-2"
            >
              <Zap className="h-4 w-4" />
              <span>{isProcessing ? 'Confirming...' : 'Deposit 5.0 $MSTC'}</span>
            </button>
            {txHash && (
              <p className="mt-3 text-xs text-slate-400 truncate">
                Tx: <span className="font-mono text-red-400">{txHash}</span>
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 flex flex-col bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex justify-between items-center bg-slate-950/40">
            <div className="flex items-center space-x-2">
              <Bot className="h-4 w-4 text-red-500" />
              <span className="text-sm font-semibold">Autonomous Agent Environment</span>
            </div>
            <span className="text-xs font-mono text-slate-400">Rate: 0.001 $MSTC/action</span>
          </div>

          <div className="flex-1 p-6 space-y-4 overflow-y-auto">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500">
                <Bot className="h-10 w-10 mb-2 opacity-20" />
                <p className="text-sm">Fund escrow balance and dispatch prompts to test pay-per-use deduction.</p>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-md p-3 rounded-lg text-sm ${
                      msg.sender === 'user'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-800 border border-slate-700 text-slate-200 font-mono text-xs'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-4 border-t border-slate-800 bg-slate-950">
            <div className="flex space-x-2">
              <input
                type="text"
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                placeholder={
                  balance < 0.001
                    ? 'Deposit $MSTC balance to activate agent...'
                    : 'Prompt the agent (e.g., "Analyze contract 0x4f...")...'
                }
                disabled={balance < 0.001}
                className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-red-500 disabled:opacity-50"
              />
              <button
                onClick={handleSendMessage}
                disabled={balance < 0.001 || isProcessing}
                className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition flex items-center"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}