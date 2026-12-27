import React, { useState } from 'react';
import { FaInstagram } from 'react-icons/fa';
import './Contact.css';

const Contact = () => {
  const [hovered, setHovered] = useState(false);

  return (
    <div className="register-container">
      <div className="header-text">
        <div className="header-line"></div>
        <h1>
          <span className="stroke-text">READY TO</span> <span className="white-text">LEVEL UP</span><br />
          <span className="fill-text">YOUR BODY /</span><br />
          <span className="fill-text">BUSINESS</span><br />
          <span className="stroke-text">WITH US?</span>
        </h1>
      </div>

      <div className="contact-info-box">
        <h3>Contact Us</h3>
        <a
          href="https://www.instagram.com/run_and_develop?igsh=MW9pdzV0YXBlZGZtaA=="
          target="_blank"
          rel="noopener noreferrer"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          aria-label="Run and develop on Instagram"
        >
          <FaInstagram aria-hidden="true" style={{ opacity: hovered ? 1 : 0.9 }} />
          <span>Run and develop</span>
        </a>
      </div>
    </div>
  );
};

export default Contact;
