import { Navigate, useParams } from 'react-router-dom'
import { LEGAL_DOCS, LEGAL_VERSION } from '../data/legal'
import './Legal.css'

export function LegalText({ doc }) {
    const { intro, sections } = LEGAL_DOCS[doc]
    return (
        <>
            <p>{intro}</p>
            {sections.map(([heading, text]) => (
                <section key={heading}>
                    <h2>{heading}</h2>
                    <p>{text}</p>
                </section>
            ))}
        </>
    )
}

export default function Legal() {
    const { doc } = useParams()
    if (!Object.hasOwn(LEGAL_DOCS, doc)) return <Navigate to="/" replace />
    return (
        <main className="legal-page">
            <h1>{LEGAL_DOCS[doc].title}</h1>
            <p className="legal-version">Version {LEGAL_VERSION}</p>
            <LegalText doc={doc} />
        </main>
    )
}
