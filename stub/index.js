'use strict';

const { createStub } = require('./loan-review-stub');

const port = Number(process.env.STUB_PORT || 9090);
createStub().listen(port, () => console.log(`loan-review stub listening on ${port}`));
