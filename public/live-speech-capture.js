// Passes microphone sound to live speech recognition in tenth-of-a-second pieces.
class Capture extends AudioWorkletProcessor{
 constructor(){super();this.piece=new Float32Array(1600);this.filled=0;this.port.onmessage=()=>{this.port.postMessage({samples:this.piece.slice(0,this.filled),last:true});this.filled=0;};}
 process([input]){const sound=input[0];if(sound)for(const value of sound){this.piece[this.filled++]=value;if(this.filled===1600){this.port.postMessage({samples:this.piece.slice()});this.filled=0;}}return true;}
}
registerProcessor('openboard-capture',Capture);
