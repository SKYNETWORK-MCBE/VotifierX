import { VotifierServer } from '../src';

const server = new VotifierServer({ port: 8193 });

server.on('vote', (vote) => {
  console.log(vote);
});

server.on('tokenGenerated', ({ serviceName, token }) => {
  console.log(`Generated the ${serviceName} token: ${token}`);
});

server.on('error', (err) => {
  console.error(err);
});

await server.start();
