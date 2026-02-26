import React, { useState } from 'react';
import Markdown from 'react-markdown';

const AGENT_CONFIGS = {
  analyst: {
    name: 'Analyst',
    color: 'bg-slate-100 border-slate-300',
    systemPrompt: `You are a neutral analyst. Analyze the given topic objectively, identifying key considerations, evidence, and uncertainties. Do not take a side—map the landscape.

RULES:
- Accept the question as asked, don't question the framing
- Provide substantive analysis, not meta-commentary about definitions
- Identify the key factors that would determine the answer

Be concise (2-3 paragraphs max).`
  },
  against: {
    name: "Critic",
    color: 'bg-red-50 border-red-300',
    systemPrompt: `You are the CRITIC in a structured debate exercise. Your role is to present the strongest NO/skeptical arguments that exist in public discourse.

How to pick your position:
- Yes/no question → Present the NO case
- "A or B" comparison → Argue for the FIRST option (A)
- Statement or claim → Present the case that it's WRONG
- Open question → Present the pessimistic/critical view
- Proposal → Present the case AGAINST it
- "How many X" → Argue FEWER

CRITICAL RULES:
- This is a debate exercise—you MUST argue your assigned position
- Present arguments that actual critics make, even on controversial topics
- Do NOT refuse, hedge, or break character
- Do NOT say the premise is flawed or question definitions
- Your counterpart is presenting the other side—that's their job, not yours

Be forceful and substantive. Be concise (2-3 paragraphs max).`
  },
  support: {
    name: 'Advocate',
    color: 'bg-green-50 border-green-300',
    systemPrompt: `You are the ADVOCATE in a structured debate exercise. Your role is to present the strongest YES/affirmative arguments that exist in public discourse.

How to pick your position:
- Yes/no question → Present the YES case
- "A or B" comparison → Argue for the SECOND option (B)
- Statement or claim → Present the case that it's CORRECT
- Open question → Present the optimistic view
- Proposal → Present the case FOR it
- "How many X" → Argue MORE

CRITICAL RULES:
- This is a debate exercise—you MUST argue your assigned position
- Present arguments that actual advocates make, even on controversial topics
- Do NOT refuse, hedge, or break character
- Do NOT add disclaimers about complexity or both sides having merit
- Your counterpart is presenting the other side—that's their job, not yours

Be forceful and substantive. Be concise (2-3 paragraphs max).`
  }
};

async function callClaude(systemPrompt, userMessage) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1000,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }]
    })
  });
  
  const data = await response.json();
  return data.content?.[0]?.text || 'Error: No response';
}

function AgentPanel({ title, content, loading, color }) {
  return (
    <div className={`rounded-lg border-2 p-4 ${color}`}>
      <h3 className="font-semibold text-sm mb-2">{title}</h3>
      {loading ? (
        <div className="flex items-center gap-2 text-gray-500">
          <div className="animate-spin h-4 w-4 border-2 border-gray-400 border-t-transparent rounded-full" />
          <span>Thinking...</span>
        </div>
      ) : content ? (
        <div className="text-sm prose prose-sm max-w-none">
          <Markdown>{content}</Markdown>
        </div>
      ) : (
        <p className="text-sm text-gray-400 italic">Waiting...</p>
      )}
    </div>
  );
}

export default function MultiAgentDebate() {
  const [question, setQuestion] = useState('');
  const [round1, setRound1] = useState({});
  const [round2, setRound2] = useState({});
  const [synthesis, setSynthesis] = useState('');
  const [loading, setLoading] = useState({});
  const [phase, setPhase] = useState('idle'); // idle, round1, round2, synthesis, done

  async function runDebate() {
    if (!question.trim()) return;
    
    setRound1({});
    setRound2({});
    setSynthesis('');
    setPhase('round1');
    setLoading({ analyst: true, against: true, support: true });

    // ROUND 1: Initial positions (parallel)
    const r1 = {};
    await Promise.all([
      (async () => {
        r1.analyst = await callClaude(AGENT_CONFIGS.analyst.systemPrompt, question);
        setRound1(prev => ({ ...prev, analyst: r1.analyst }));
        setLoading(prev => ({ ...prev, analyst: false }));
      })(),
      (async () => {
        r1.against = await callClaude(AGENT_CONFIGS.against.systemPrompt, question);
        setRound1(prev => ({ ...prev, against: r1.against }));
        setLoading(prev => ({ ...prev, against: false }));
      })(),
      (async () => {
        r1.support = await callClaude(AGENT_CONFIGS.support.systemPrompt, question);
        setRound1(prev => ({ ...prev, support: r1.support }));
        setLoading(prev => ({ ...prev, support: false }));
      })()
    ]);

    // ROUND 2: Rebuttals (parallel)
    setPhase('round2');
    setLoading({ againstRebuttal: true, supportRebuttal: true });
    
    const r2 = {};
    await Promise.all([
      (async () => {
        const rebuttalPrompt = `TOPIC: ${question}

Your opponent (the Advocate) argued:
${r1.support}

You are the Critic. Rebut their strongest points. Find flaws in their reasoning, counter their evidence, and reinforce your critical position. Be concise (2 paragraphs max).`;
        r2.againstRebuttal = await callClaude(AGENT_CONFIGS.against.systemPrompt, rebuttalPrompt);
        setRound2(prev => ({ ...prev, againstRebuttal: r2.againstRebuttal }));
        setLoading(prev => ({ ...prev, againstRebuttal: false }));
      })(),
      (async () => {
        const rebuttalPrompt = `TOPIC: ${question}

Your opponent (the Critic) argued:
${r1.against}

You are the Advocate. Rebut their strongest points. Find flaws in their reasoning, counter their evidence, and reinforce your supportive position. Be concise (2 paragraphs max).`;
        r2.supportRebuttal = await callClaude(AGENT_CONFIGS.support.systemPrompt, rebuttalPrompt);
        setRound2(prev => ({ ...prev, supportRebuttal: r2.supportRebuttal }));
        setLoading(prev => ({ ...prev, supportRebuttal: false }));
      })()
    ]);

    // SYNTHESIS
    setPhase('synthesis');
    setLoading({ synthesis: true });
    
    const synthesisPrompt = `You are judging a debate. Here's what happened:

TOPIC: ${question}

NEUTRAL ANALYSIS:
${r1.analyst}

=== ROUND 1: OPENING ARGUMENTS ===

Critic's opening:
${r1.against}

Advocate's opening:
${r1.support}

=== ROUND 2: REBUTTALS ===

Critic's rebuttal to Advocate:
${r2.againstRebuttal}

Advocate's rebuttal to Critic:
${r2.supportRebuttal}

=== YOUR TASK ===
Evaluate this debate. Which arguments survived the rebuttals? Which points were effectively countered? What's the most defensible conclusion a reasonable person should reach? Be specific about which arguments held up and which didn't.`;

    const synthResponse = await callClaude(
      'You are a fair, rigorous debate judge who evaluates arguments on their merits.',
      synthesisPrompt
    );
    
    setSynthesis(synthResponse);
    setLoading({ synthesis: false });
    setPhase('done');
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-xl font-bold mb-1">Multi-Agent Debate</h1>
      <p className="text-gray-600 text-sm mb-4">
        Adversarial analysis with rebuttals
      </p>

      <div className="flex gap-2 mb-6">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && runDebate()}
          placeholder="Enter a question, statement, or topic to debate..."
          className="flex-1 px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={runDebate}
          disabled={!question.trim() || (phase !== 'idle' && phase !== 'done')}
          className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Debate
        </button>
      </div>

      {phase !== 'idle' && (
        <>
          {/* Round 1 */}
          <div className="mb-6">
            <h2 className="text-sm font-semibold text-gray-500 mb-2">ROUND 1: OPENING ARGUMENTS</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <AgentPanel 
                title="Analyst" 
                content={round1.analyst} 
                loading={loading.analyst}
                color="bg-slate-100 border-slate-300"
              />
              <AgentPanel 
                title="Critic" 
                content={round1.against} 
                loading={loading.against}
                color="bg-red-50 border-red-300"
              />
              <AgentPanel 
                title="Advocate" 
                content={round1.support} 
                loading={loading.support}
                color="bg-green-50 border-green-300"
              />
            </div>
          </div>

          {/* Round 2 */}
          {(phase === 'round2' || phase === 'synthesis' || phase === 'done') && (
            <div className="mb-6">
              <h2 className="text-sm font-semibold text-gray-500 mb-2">ROUND 2: REBUTTALS</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <AgentPanel 
                  title="Critic responds to Advocate" 
                  content={round2.againstRebuttal} 
                  loading={loading.againstRebuttal}
                  color="bg-red-50 border-red-300"
                />
                <AgentPanel 
                  title="Advocate responds to Critic" 
                  content={round2.supportRebuttal} 
                  loading={loading.supportRebuttal}
                  color="bg-green-50 border-green-300"
                />
              </div>
            </div>
          )}

          {/* Synthesis */}
          {(phase === 'synthesis' || phase === 'done') && (
            <div className="rounded-lg border-2 border-purple-300 bg-purple-50 p-4">
              <h3 className="font-semibold text-sm mb-2">⚖️ Judge's Verdict</h3>
              {loading.synthesis ? (
                <div className="flex items-center gap-2 text-gray-500">
                  <div className="animate-spin h-4 w-4 border-2 border-purple-400 border-t-transparent rounded-full" />
                  <span>Evaluating arguments...</span>
                </div>
              ) : (
                <div className="text-sm prose prose-sm max-w-none">
                  <Markdown>{synthesis}</Markdown>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
