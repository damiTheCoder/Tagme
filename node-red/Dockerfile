FROM nodered/node-red:latest

# RedBot provides the WhatsApp Cloud API receiver at /redbot/whatsapp.
RUN npm install --no-fund --no-audit node-red-contrib-chatbot

COPY settings.js /data/settings.js
COPY flows.json /data/flows.json
