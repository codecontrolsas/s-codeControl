import Image from 'next/image';
import type { CSSProperties } from 'react';
import { clients } from './clientsData';
import styles from './MarketingLanding.module.css';

export default function Clients() {
  return (
    <section className={styles['wrap'] + ' ' + styles['clients']} aria-labelledby="clientes-titulo">
      <div className={styles['section-head']}>
        <h2 id="clientes-titulo">
          Empresas que
          <br />
          nos eligieron.
        </h2>
        <p>
          Transporte, grúas, industria, consultoría ambiental y control documental. Rubros distintos, cada uno con su
          forma de trabajar.
        </p>
      </div>
      <ul className={styles['clients-list']}>
        {clients.map(({ name, logo, width, height, displayWidth }) => (
          <li key={name}>
            <Image
              src={`/clientes/${logo}`}
              alt={name}
              width={width}
              height={height}
              sizes={`${displayWidth}px`}
              style={{ '--logo-width': `${displayWidth}px` } as CSSProperties}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
