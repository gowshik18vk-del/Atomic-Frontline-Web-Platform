import React from 'react';
import { LegalLayout, LegalList, LegalSection } from './LegalLayout';

export const TermsPage: React.FC = () => (
  <LegalLayout
    eyebrow="Legal // Terms of Service"
    title="Terms & Conditions"
    lastUpdated="10 December 2026"
    intro="Welcome to Atomic Frontline. These Terms & Conditions (“Terms”) govern your access to and use of the Atomic Frontline website, browser game, and downloadable game builds (together, the “Services”). By accessing or using the Services, you agree to these Terms. If you do not agree, please do not use the Services."
  >
    <LegalSection heading="1. Who We Are">
      <p>
        “Atomic Frontline”, “we”, “us” and “our” refer to the Atomic Frontline project and its operator, who
        publishes the game and this website. Questions about these Terms can be raised through the official
        project channels listed in the website footer, including our{' '}
        <a href="https://github.com/gowshik18vk-del/Atomic-Frontline-Web-Platform/issues" target="_blank" rel="noopener noreferrer">
          GitHub issue tracker
        </a>
        .
      </p>
    </LegalSection>

    <LegalSection heading="2. Eligibility & Accounts">
      <LegalList>
        <li>
          You must be able to form a binding agreement under applicable law to use the Services. If you are under
          18, you may only use the Services with the permission and supervision of a parent or legal guardian.
        </li>
        <li>
          Browser gameplay and game downloads require sign-in (Google sign-in or email and password) so we can
          verify your session and prevent abuse of download links.
        </li>
        <li>
          You are responsible for keeping your sign-in credentials confidential and for all activity under your
          account. Notify us promptly via the contact channels above if you suspect unauthorised access.
        </li>
        <li>Provide accurate information when registering, and keep it up to date in your account profile.</li>
      </LegalList>
    </LegalSection>

    <LegalSection heading="3. Licence to Play & Download">
      <p>
        Subject to these Terms, we grant you a personal, non-exclusive, non-transferable, revocable licence to
        install and play Atomic Frontline on devices you own or control, and to access the browser version for
        your personal, non-commercial entertainment.
      </p>
      <LegalList>
        <li>You may not sell, rent, lease, redistribute, or publicly mirror the game builds or this website’s content.</li>
        <li>
          Download links are issued per signed-in account and expire after a short period. Do not share download
          tickets or session links with others.
        </li>
        <li>All game content — including names, artwork, maps, weapons and audio — belongs to us or our licensors.</li>
      </LegalList>
    </LegalSection>

    <LegalSection heading="4. Acceptable Use & Conduct">
      <p>When using the Services, including multiplayer lobbies and optional voice communication, you agree not to:</p>
      <LegalList>
        <li>Use cheats, aimbots, exploits, modded clients, or any tool that gains an unfair advantage or disrupts matches.</li>
        <li>Circumvent sign-in, session verification, download-ticket checks, or other access controls.</li>
        <li>Harass, threaten, impersonate, or abuse other players through voice, names, or any in-game channel.</li>
        <li>Interfere with servers or networks, attempt denial-of-service attacks, or probe for vulnerabilities outside responsible disclosure.</li>
        <li>Reverse engineer, decompile, or extract game assets except where applicable law expressly permits it.</li>
        <li>Use the Services for any unlawful purpose, or upload unlawful content through administrator or profile features.</li>
      </LegalList>
    </LegalSection>

    <LegalSection heading="5. In-Game Content & Purchases">
      <LegalList>
        <li>
          In-game items, currency, skins and unlocks are virtual content with no cash value. They may be adjusted,
          balanced, or removed at any time as part of normal game development.
        </li>
        <li>
          If paid content or packs are offered in the future, they will be sold through reputable third-party
          payment processors under their terms, and any charges will be shown clearly before purchase. Virtual
          content is generally non-refundable once delivered, except where applicable consumer law requires
          otherwise.
        </li>
        <li>We may change, balance, or retire weapons, maps, modes and features at any time without notice.</li>
      </LegalList>
    </LegalSection>

    <LegalSection heading="6. Third-Party Services & Links">
      <p>
        The Services rely on third-party providers — including Google Firebase (sign-in and data services), our
        hosting provider, and GitHub (release downloads). Your use of those services is also subject to their
        respective terms and privacy policies. Links to external sites are provided for convenience; we do not
        control or endorse third-party content.
      </p>
    </LegalSection>

    <LegalSection heading="7. Availability & Changes to the Services">
      <p>
        We may add, modify, suspend, or discontinue parts of the Services at any time — for example during
        maintenance, security incidents, or development of new builds. Browser play and online features depend on
        network availability, your device, and third-party infrastructure, and are not guaranteed to be
        uninterrupted or error-free.
      </p>
    </LegalSection>

    <LegalSection heading="8. Disclaimer of Warranties">
      <p>
        The Services are provided <strong>“as is” and “as available”</strong>, without warranties of any kind,
        express or implied, including fitness for a particular purpose, accuracy, or non-infringement. Game
        builds are provided for entertainment purposes; always download builds only from this official website.
      </p>
    </LegalSection>

    <LegalSection heading="9. Limitation of Liability">
      <p>
        To the maximum extent permitted by applicable law, we will not be liable for indirect, incidental,
        special, consequential, or punitive damages arising from your use of the Services, including loss of data,
        game progress, or virtual items. Nothing in these Terms excludes liability that cannot be excluded under
        applicable law.
      </p>
    </LegalSection>

    <LegalSection heading="10. Suspension & Termination">
      <p>
        We may suspend or terminate access to accounts or features that violate these Terms or threaten the
        integrity of the Services, with or without notice depending on severity. You may stop using the Services
        at any time; account deletion requests can be made through the contact channels in Section 1.
      </p>
    </LegalSection>

    <LegalSection heading="11. Changes to These Terms">
      <p>
        We may update these Terms from time to time. Material changes will be posted on this page with a new
        “Last updated” date, and version notes will also appear on our Updates page. Continued use of the Services
        after changes take effect constitutes acceptance of the updated Terms.
      </p>
    </LegalSection>

    <LegalSection heading="12. Governing Law">
      <p>
        These Terms are governed by the laws of India, without regard to conflict-of-laws rules. Courts located in
        India will have exclusive jurisdiction over disputes arising under these Terms, subject to any mandatory
        consumer rights you hold under the law of your country of residence.
      </p>
    </LegalSection>
  </LegalLayout>
);
