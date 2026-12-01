// Linux/amd64 Cloud Run renderer launcher. The filter is inherited on fork
// and exec, including by every Chromium subprocess. Fail closed on any error.
#include <errno.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#define FIELD(member) offsetof(struct seccomp_data, member)
#define LOAD(member) BPF_STMT(BPF_LD|BPF_W|BPF_ABS, FIELD(member))
#define EQ(n,j,k) BPF_JUMP(BPF_JMP|BPF_JEQ|BPF_K,(n),(j),(k))
#define RET(v) BPF_STMT(BPF_RET|BPF_K,(v))
#define REFUSE (SECCOMP_RET_ERRNO|EPERM)
#define BLOCK(n) EQ(__NR_##n,0,1),RET(REFUSE)
int main(int argc,char **argv){
  if(argc<2)return 125;
  struct sock_filter code[]={
    LOAD(arch),EQ(AUDIT_ARCH_X86_64,1,0),RET(SECCOMP_RET_KILL_PROCESS),
    LOAD(nr),BPF_JUMP(BPF_JMP|BPF_JSET|BPF_K,0x40000000,0,1),RET(REFUSE),
    BLOCK(io_uring_setup),BLOCK(ptrace),BLOCK(process_vm_readv),
    BLOCK(process_vm_writev),BLOCK(pidfd_getfd),BLOCK(bpf),
    EQ(__NR_socket,1,0),EQ(__NR_socketpair,0,3),
    LOAD(args[0]),EQ(AF_UNIX,1,0),RET(REFUSE),
    RET(SECCOMP_RET_ALLOW)
  };
  struct sock_fprog p={.len=sizeof(code)/sizeof(code[0]),.filter=code};
  if(prctl(PR_SET_NO_NEW_PRIVS,1,0,0,0)||prctl(PR_SET_SECCOMP,SECCOMP_MODE_FILTER,&p)){
    perror("cannot install renderer network filter");return 125;
  }
  if(!strcmp(argv[1],"--check")){
    int families[]={AF_INET,AF_INET6,AF_PACKET};
    for(size_t i=0;i<3;i++)if(socket(families[i],SOCK_STREAM,0)>=0||errno!=EPERM)return 125;
    return 0;
  }
  execvp(argv[1],argv+1);perror("renderer executable");return 125;
}
