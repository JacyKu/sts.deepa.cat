import { Muted, Page, Title } from './ui';
import styles from '../styles/Legal.module.css';

export default function LegalPage({ title, meta, sections }) {
    return (
        <Page className={styles.container}>
            <Title className={styles.title}>{title}</Title>
            <Muted className={styles.meta}>{meta}</Muted>
            {sections.map((section, i) => (
                <section key={i} className={styles.section}>
                    <h2 className={styles.heading}>{section.heading}</h2>
                    {section.paragraphs?.map((paragraph, j) => (
                        <Muted as="p" key={j} className={styles.paragraph}>
                            {paragraph}
                        </Muted>
                    ))}
                    {section.items ? (
                        <ul className={styles.list}>
                            {section.items.map((item, j) => (
                                <li key={j}>{item}</li>
                            ))}
                        </ul>
                    ) : null}
                </section>
            ))}
        </Page>
    );
}
